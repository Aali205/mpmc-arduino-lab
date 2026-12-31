package edu.mpmc.arduinolab.phone

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.InputType
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.google.android.material.button.MaterialButton
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.materialswitch.MaterialSwitch
import com.google.android.material.slider.Slider
import com.google.android.material.textfield.TextInputEditText
import java.util.Locale

/**
 * The single screen: connection card, serial terminal, sensor streaming and
 * the BLE proximity beacon. Everything the app sends that starts with '@' is
 * a control line for the PC; everything else is raw text for the Arduino.
 */
class MainActivity : AppCompatActivity(), BluetoothLink.Listener, Advertiser.Listener {

    private lateinit var prefs: SharedPreferences
    private lateinit var link: BluetoothLink
    private lateinit var streamer: SensorStreamer
    private lateinit var advertiser: Advertiser
    private val handler = Handler(Looper.getMainLooper())

    private val bluetoothAdapter: BluetoothAdapter?
        get() = (getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

    // Views
    private lateinit var tvStatus: TextView
    private lateinit var btnDisconnect: MaterialButton
    private lateinit var terminalScroll: ScrollView
    private lateinit var tvTerminal: TextView
    private lateinit var etSend: TextInputEditText
    private lateinit var swStream: MaterialSwitch
    private lateinit var tvSensorValues: TextView
    private lateinit var tvDistance: TextView
    private lateinit var sliderDistance: Slider
    private lateinit var swAdvertise: MaterialSwitch
    private lateinit var tvAdvertiseStatus: TextView

    private val terminal = StringBuilder()
    private var wasConnected = false

    // Control lines from the PC ("@name …" at the start of a line) are not shown in the terminal.
    private val rxCtrl = StringBuilder()
    private var rxInCtrl = false
    private var rxAtLineStart = true

    /** The Bluetooth name the student gave the HC-05 on the bench (sent by the PC after @hello). */
    private var labName: String? = null

    // ---- Bluetooth readiness: permissions first, then the adapter switched on ----

    private class PendingAction(val action: () -> Unit, val onFail: () -> Unit)

    private var pendingBt: PendingAction? = null

    private val btPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            val pending = pendingBt ?: return@registerForActivityResult
            pendingBt = null
            if (hasBluetoothPermissions()) {
                withBluetoothReady(pending.onFail, pending.action)
            } else {
                toast(R.string.msg_permission_denied)
                pending.onFail()
            }
        }

    private val enableBtLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val pending = pendingBt ?: return@registerForActivityResult
            pendingBt = null
            if (result.resultCode == Activity.RESULT_OK) {
                pending.action()
            } else {
                toast(R.string.msg_bt_disabled)
                pending.onFail()
            }
        }

    private val micPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) streamer.refreshMic() else toast(R.string.msg_mic_denied)
        }

    // ---- Periodic work ----

    private val heartbeat = object : Runnable {
        override fun run() {
            if (!link.isConnected) return
            link.send("@hb\n")
            handler.postDelayed(this, HEARTBEAT_MS)
        }
    }

    private var lastDistanceSentAt = 0L
    private var pendingDistance: Float? = null
    private val distanceFlush = Runnable {
        val value = pendingDistance
        pendingDistance = null
        if (value != null) sendDistance(value)
    }

    // ---- Lifecycle ----

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        link = BluetoothLink(this)
        advertiser = Advertiser(this)
        streamer = SensorStreamer(this) { sample ->
            tvSensorValues.text = formatSample(sample)
            if (link.isConnected) link.send(sample.toLine())
        }

        tvStatus = findViewById(R.id.tvStatus)
        btnDisconnect = findViewById(R.id.btnDisconnect)
        terminalScroll = findViewById(R.id.terminalScroll)
        tvTerminal = findViewById(R.id.tvTerminal)
        etSend = findViewById(R.id.etSend)
        swStream = findViewById(R.id.swStream)
        tvSensorValues = findViewById(R.id.tvSensorValues)
        tvDistance = findViewById(R.id.tvDistance)
        sliderDistance = findViewById(R.id.sliderDistance)
        swAdvertise = findViewById(R.id.swAdvertise)
        tvAdvertiseStatus = findViewById(R.id.tvAdvertiseStatus)

        setupConnectionCard()
        setupTerminalCard()
        setupSensorsCard()
        setupProximityCard()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        streamer.stop()
        advertiser.stop()
        link.disconnect(null)
        super.onDestroy()
    }

    // ---- 1. Connection ----

    private fun setupConnectionCard() {
        findViewById<MaterialButton>(R.id.btnPickDevice).setOnClickListener {
            withBluetoothReady { showDevicePicker() }
        }
        findViewById<MaterialButton>(R.id.btnConnectLast).setOnClickListener {
            withBluetoothReady { connectToLast() }
        }
        btnDisconnect.setOnClickListener { link.disconnect(null) }
    }

    private fun bluetoothPermissions(): List<String> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            listOf(
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_ADVERTISE,
            )
        } else {
            emptyList() // BLUETOOTH / BLUETOOTH_ADMIN are install-time permissions before Android 12
        }

    private fun hasBluetoothPermissions(): Boolean = bluetoothPermissions().all {
        ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
    }

    /** Runs [action] once the Bluetooth permissions are granted and the adapter is on; [onFail] otherwise. */
    private fun withBluetoothReady(onFail: () -> Unit = {}, action: () -> Unit) {
        val adapter = bluetoothAdapter
        if (adapter == null) {
            toast(R.string.msg_no_bluetooth)
            onFail()
            return
        }
        if (!hasBluetoothPermissions()) {
            pendingBt = PendingAction(action, onFail)
            btPermissionLauncher.launch(bluetoothPermissions().toTypedArray())
            return
        }
        if (!adapter.isEnabled) {
            pendingBt = PendingAction(action, onFail)
            try {
                enableBtLauncher.launch(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE))
            } catch (e: Exception) { // no activity to handle it, or SecurityException
                pendingBt = null
                toast(R.string.msg_bt_disabled)
                onFail()
            }
            return
        }
        action()
    }

    @SuppressLint("MissingPermission") // withBluetoothReady() checked BLUETOOTH_CONNECT
    private fun showDevicePicker() {
        val adapter = bluetoothAdapter ?: return
        val devices: List<BluetoothDevice> = try {
            adapter.bondedDevices.orEmpty().toList()
        } catch (e: SecurityException) {
            emptyList()
        }
        if (devices.isEmpty()) {
            toast(R.string.dialog_no_paired)
            return
        }
        val labels: Array<CharSequence> = Array(devices.size) { i ->
            val saved = savedLabName(devices[i].address)
            if (saved != null) {
                getString(R.string.picker_named, saved, deviceName(devices[i])) + "\n" + devices[i].address
            } else {
                "${deviceName(devices[i])}\n${devices[i].address}"
            }
        }
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.dialog_pick_title)
            .setItems(labels) { _, which -> connectTo(devices[which]) }
            .setNegativeButton(R.string.dialog_cancel, null)
            .show()
    }

    private fun connectToLast() {
        val address = prefs.getString(KEY_LAST_DEVICE, null)
        if (address.isNullOrEmpty()) {
            toast(R.string.msg_no_last_device)
            return
        }
        val adapter = bluetoothAdapter ?: return
        val device = try {
            adapter.getRemoteDevice(address)
        } catch (e: IllegalArgumentException) {
            toast(R.string.msg_no_last_device)
            return
        }
        connectTo(device)
    }

    private fun connectTo(device: BluetoothDevice) {
        val adapter = bluetoothAdapter ?: return
        prefs.edit().putString(KEY_LAST_DEVICE, device.address).apply()
        link.connect(adapter, device)
    }

    /** The HC-05 name last reported by this PC, so the picker lists the PC under the student's name. */
    private fun savedLabName(address: String?): String? =
        address?.let { prefs.getString(KEY_LAB_NAME + it, null)?.takeIf { n -> n.isNotBlank() } }

    private fun connectedText(device: BluetoothDevice): String {
        val name = labName ?: savedLabName(device.address)
        return if (name != null) {
            getString(R.string.status_connected_named, name, deviceName(device))
        } else {
            getString(R.string.status_connected, deviceName(device))
        }
    }

    @SuppressLint("MissingPermission")
    private fun deviceName(device: BluetoothDevice): String {
        val name: String? = try {
            device.name
        } catch (e: SecurityException) {
            null
        }
        return name ?: device.address ?: getString(R.string.unknown_device)
    }

    // BluetoothLink.Listener (main thread)

    override fun onConnecting(device: BluetoothDevice) {
        wasConnected = false
        labName = null
        rxCtrl.setLength(0)
        rxInCtrl = false
        rxAtLineStart = true
        tvStatus.text = getString(R.string.status_connecting, deviceName(device))
        btnDisconnect.isEnabled = true
    }

    override fun onConnected(device: BluetoothDevice) {
        wasConnected = true
        tvStatus.text = connectedText(device)
        btnDisconnect.isEnabled = true
        link.send("@hello ${Build.MODEL} ${BuildConfig.VERSION_NAME}\n")
        handler.removeCallbacks(heartbeat)
        handler.postDelayed(heartbeat, HEARTBEAT_MS)
        sendDistance(sliderDistance.value) // tell the PC where the slider already is
    }

    override fun onDisconnected(reason: String?) {
        handler.removeCallbacks(heartbeat)
        btnDisconnect.isEnabled = false
        tvStatus.text = when {
            reason == null -> getString(R.string.status_disconnected)
            wasConnected -> getString(R.string.status_lost, reason)
            else -> getString(R.string.msg_connect_failed, reason)
        }
        wasConnected = false
    }

    override fun onReceived(text: String) {
        val shown = StringBuilder(text.length)
        for (ch in text) {
            if (rxInCtrl) {
                if (ch == '\n') {
                    handleControl(rxCtrl.toString())
                    rxCtrl.setLength(0)
                    rxInCtrl = false
                    rxAtLineStart = true
                } else if (rxCtrl.length < 512) {
                    rxCtrl.append(ch)
                }
                continue
            }
            if (rxAtLineStart && ch == '@') {
                rxInCtrl = true
                rxCtrl.setLength(0)
                continue
            }
            rxAtLineStart = ch == '\n'
            shown.append(ch)
        }
        if (shown.isNotEmpty()) appendTerminal(shown.toString())
    }

    /** A control line from the PC without its leading '@': "name <HC-05 name>". */
    private fun handleControl(line: String) {
        val parts = line.trim().split(Regex("\\s+"), limit = 2)
        if (parts.firstOrNull() == "name") {
            val name = parts.getOrNull(1)?.trim()?.takeIf { it.isNotEmpty() }
            labName = name
            val device = link.device
            if (device != null) {
                prefs.edit().putString(KEY_LAB_NAME + device.address, name).apply()
                if (link.isConnected) tvStatus.text = connectedText(device)
            }
        }
    }

    // ---- 2. Terminal ----

    private fun setupTerminalCard() {
        findViewById<MaterialButton>(R.id.btnSend).setOnClickListener { sendFromEditor() }
        etSend.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEND) {
                sendFromEditor()
                true
            } else {
                false
            }
        }
        findViewById<MaterialButton>(R.id.btnClear).setOnClickListener {
            terminal.setLength(0)
            tvTerminal.setText(R.string.terminal_empty)
        }
        val ids = intArrayOf(
            R.id.btnQuick0, R.id.btnQuick1, R.id.btnQuick2,
            R.id.btnQuick3, R.id.btnQuick4, R.id.btnQuick5,
        )
        for (i in ids.indices) {
            val button = findViewById<MaterialButton>(ids[i])
            button.text = quickLabel(i)
            button.setOnClickListener { sendUserText(quickLabel(i)) }
            button.setOnLongClickListener {
                editQuickLabel(i, button)
                true
            }
        }
    }

    private fun sendFromEditor() {
        val text = etSend.text?.toString().orEmpty()
        if (!sendUserText(text)) return
        etSend.setText("")
    }

    /** Sends [text] + newline to the Arduino; false (with a toast) when not connected. */
    private fun sendUserText(text: String): Boolean {
        if (!link.isConnected) {
            toast(R.string.msg_not_connected)
            return false
        }
        link.sendLine(text)
        return true
    }

    private fun quickLabel(index: Int): String =
        prefs.getString(KEY_QUICK + index, null) ?: DEFAULT_QUICK[index]

    private fun editQuickLabel(index: Int, button: MaterialButton) {
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT
            setText(quickLabel(index))
            setSelection(text.length)
        }
        val pad = (20 * resources.displayMetrics.density).toInt()
        val container = FrameLayout(this).apply {
            setPadding(pad, pad / 2, pad, 0)
            addView(input)
        }
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.dialog_edit_quick_title)
            .setView(container)
            .setPositiveButton(R.string.dialog_ok) { _, _ ->
                val label = input.text.toString().trim()
                if (label.isNotEmpty()) {
                    prefs.edit().putString(KEY_QUICK + index, label).apply()
                    button.text = label
                }
            }
            .setNegativeButton(R.string.dialog_cancel, null)
            .show()
    }

    private fun appendTerminal(text: String) {
        terminal.append(text)
        if (terminal.length > TERMINAL_LIMIT) {
            terminal.delete(0, terminal.length - TERMINAL_LIMIT)
        }
        tvTerminal.text = terminal.toString()
        // Keep the newest line in view. scrollTo() only moves the terminal's own
        // scroller: fullScroll(FOCUS_DOWN) also moved the focus (so the text box
        // lost the keyboard) and asked the page to scroll the terminal on screen
        // every half second, which pushed the text box under the keyboard.
        terminalScroll.post { terminalScroll.scrollTo(0, tvTerminal.bottom) }
    }

    // ---- 3. Sensors ----

    private fun setupSensorsCard() {
        swStream.setOnCheckedChangeListener { _, checked ->
            if (checked) {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) !=
                    PackageManager.PERMISSION_GRANTED
                ) {
                    micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
                streamer.start() // runs without the microphone until it is granted
            } else {
                streamer.stop()
                tvSensorValues.setText(R.string.sensor_idle)
            }
        }
        updateDistanceLabel(sliderDistance.value)
        sliderDistance.addOnChangeListener { _, value, _ -> onDistanceChanged(value) }
    }

    private fun formatSample(s: SensorStreamer.Sample): String = getString(
        R.string.sensor_values,
        f2(s.ax), f2(s.ay), f2(s.az),
        f2(s.gx), f2(s.gy), f2(s.gz),
        f2(s.lux), f2(s.db),
    )

    private fun f2(value: Float): String = String.format(Locale.US, "%.2f", value)

    private fun updateDistanceLabel(value: Float) {
        tvDistance.text = getString(R.string.label_distance, f2(value))
    }

    /** At most five "@dist" lines per second; the last position always gets through. */
    private fun onDistanceChanged(value: Float) {
        updateDistanceLabel(value)
        val elapsed = SystemClock.uptimeMillis() - lastDistanceSentAt
        if (elapsed >= DISTANCE_MIN_INTERVAL_MS) {
            sendDistance(value)
        } else {
            pendingDistance = value
            handler.removeCallbacks(distanceFlush)
            handler.postDelayed(distanceFlush, DISTANCE_MIN_INTERVAL_MS - elapsed)
        }
    }

    private fun sendDistance(value: Float) {
        lastDistanceSentAt = SystemClock.uptimeMillis()
        if (link.isConnected) link.send(String.format(Locale.US, "@dist %.2f\n", value))
    }

    // ---- 4. Proximity beacon ----

    private fun setupProximityCard() {
        swAdvertise.setOnCheckedChangeListener { _, checked ->
            if (checked) {
                withBluetoothReady(onFail = { swAdvertise.isChecked = false }) {
                    if (!advertiser.start(bluetoothAdapter)) {
                        toast(R.string.msg_advertise_unsupported)
                        swAdvertise.isChecked = false
                    }
                }
            } else {
                advertiser.stop()
                tvAdvertiseStatus.setText(R.string.proximity_hint)
            }
        }
    }

    // Advertiser.Listener (main thread)

    override fun onAdvertisingStarted() {
        tvAdvertiseStatus.text = getString(R.string.msg_advertising) + "\n" + getString(R.string.proximity_hint)
    }

    override fun onAdvertisingFailed(message: String) {
        toast(getString(R.string.msg_advertise_failed, message))
        swAdvertise.isChecked = false
        tvAdvertiseStatus.setText(R.string.proximity_hint)
    }

    // ---- helpers ----

    private fun toast(resId: Int): Unit = toast(getString(resId))

    private fun toast(text: String) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
    }

    companion object {
        private const val PREFS = "mpmc_phone"
        private const val KEY_LAST_DEVICE = "last_device"
        private const val KEY_LAB_NAME = "hc05name_"
        private const val KEY_QUICK = "quick_"
        private val DEFAULT_QUICK = arrayOf("LED ON", "LED OFF", "1", "0", "A", "B")
        private const val TERMINAL_LIMIT = 4000
        private const val HEARTBEAT_MS = 2000L
        private const val DISTANCE_MIN_INTERVAL_MS = 200L
    }
}
