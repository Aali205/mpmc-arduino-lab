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
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import java.util.Locale

/**
 * The lab screen, in one of two fronts chosen on [ChooserActivity]:
 *  - Bluetooth (blue): paired devices, the HC-05 on the bench, the BLE proximity beacon;
 *  - WiFi (green): the PC's address or its QR code, the ESP-01 on the bench.
 * Both share the terminal, the quick buttons and the sensor stream. Everything
 * the app sends that starts with '@' is a control line for the PC; everything
 * else is raw text for the Arduino.
 */
class MainActivity : AppCompatActivity(), BluetoothLink.Listener, WifiLink.Listener, Advertiser.Listener {

    private lateinit var prefs: SharedPreferences
    private lateinit var btLink: BluetoothLink
    private lateinit var wifiLink: WifiLink

    /** the link of this front */
    private lateinit var link: Link
    private var wifiMode = false
    private lateinit var streamer: SensorStreamer
    private lateinit var advertiser: Advertiser
    private val handler = Handler(Looper.getMainLooper())

    private val bluetoothAdapter: BluetoothAdapter?
        get() = (getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

    // Views
    private lateinit var tvStatus: TextView
    private lateinit var btnDisconnect: MaterialButton
    private lateinit var etAddress: TextInputEditText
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

    /** The name the student gave the HC-05 / ESP-01 on the bench (sent by the PC after @hello). */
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

    /** The QR code shown in the PC's 📱 panel: "mpmc-lab://<address>:<port>". */
    private val scanLauncher = registerForActivityResult(ScanContract()) { result ->
        val text = result.contents ?: return@registerForActivityResult
        val parsed = WifiLink.parseAddress(text)
        if (parsed == null) {
            toast(getString(R.string.msg_bad_qr, text.take(40)))
        } else {
            etAddress.setText("${parsed.first}:${parsed.second}")
            connectWifi()
        }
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
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val mode = intent.getStringExtra(EXTRA_MODE) ?: prefs.getString(KEY_MODE, null) ?: MODE_BLUETOOTH
        wifiMode = mode == MODE_WIFI
        // each front has its own colours: the theme must be set before the views exist
        setTheme(if (wifiMode) R.style.Theme_MpmcPhone_WiFi else R.style.Theme_MpmcPhone_Bluetooth)
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        btLink = BluetoothLink(this)
        wifiLink = WifiLink(this)
        link = if (wifiMode) wifiLink else btLink
        advertiser = Advertiser(this)
        streamer = SensorStreamer(this) { sample ->
            tvSensorValues.text = formatSample(sample)
            if (link.isConnected) link.send(sample.toLine())
        }

        tvStatus = findViewById(R.id.tvStatus)
        btnDisconnect = findViewById(R.id.btnDisconnect)
        etAddress = findViewById(R.id.etAddress)
        terminalScroll = findViewById(R.id.terminalScroll)
        tvTerminal = findViewById(R.id.tvTerminal)
        etSend = findViewById(R.id.etSend)
        swStream = findViewById(R.id.swStream)
        tvSensorValues = findViewById(R.id.tvSensorValues)
        tvDistance = findViewById(R.id.tvDistance)
        sliderDistance = findViewById(R.id.sliderDistance)
        swAdvertise = findViewById(R.id.swAdvertise)
        tvAdvertiseStatus = findViewById(R.id.tvAdvertiseStatus)

        setupFront()
        setupConnectionCard()
        setupTerminalCard()
        setupSensorsCard()
        setupProximityCard()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        streamer.stop()
        advertiser.stop()
        btLink.disconnect(null)
        wifiLink.disconnect(null)
        super.onDestroy()
    }

    // ---- 0. The front: what differs between Bluetooth and WiFi ----

    private fun setupFront() {
        findViewById<TextView>(R.id.tvSubtitle).setText(if (wifiMode) R.string.subtitle_wifi else R.string.subtitle_bluetooth)
        findViewById<TextView>(R.id.tvModeBadge).setText(if (wifiMode) R.string.badge_wifi else R.string.badge_bluetooth)
        findViewById<TextView>(R.id.tvConnTitle).setText(if (wifiMode) R.string.title_connection_wifi else R.string.title_connection)
        findViewById<TextView>(R.id.tvTerminalTitle).setText(if (wifiMode) R.string.title_terminal_wifi else R.string.title_terminal)
        findViewById<View>(R.id.groupBluetooth).visibility = if (wifiMode) View.GONE else View.VISIBLE
        findViewById<View>(R.id.groupWifi).visibility = if (wifiMode) View.VISIBLE else View.GONE
        // the BLE beacon is a Bluetooth thing: the WiFi front does without it
        findViewById<View>(R.id.cardProximity).visibility = if (wifiMode) View.GONE else View.VISIBLE
        findViewById<MaterialButton>(R.id.btnChangeMode).setOnClickListener {
            prefs.edit().remove(KEY_MODE).apply()
            link.disconnect(null)
            startActivity(Intent(this, ChooserActivity::class.java).putExtra(ChooserActivity.EXTRA_FORCE, true))
            finish()
        }
    }

    // ---- 1. Connection ----

    private fun setupConnectionCard() {
        findViewById<MaterialButton>(R.id.btnPickDevice).setOnClickListener {
            withBluetoothReady { showDevicePicker() }
        }
        findViewById<MaterialButton>(R.id.btnConnectLast).setOnClickListener {
            withBluetoothReady { connectToLast() }
        }
        etAddress.setText(prefs.getString(KEY_LAST_ADDRESS, ""))
        etAddress.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_GO) {
                connectWifi()
                true
            } else {
                false
            }
        }
        findViewById<MaterialButton>(R.id.btnWifiConnect).setOnClickListener { connectWifi() }
        findViewById<MaterialButton>(R.id.btnScanQr).setOnClickListener {
            scanLauncher.launch(
                ScanOptions().apply {
                    setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                    setPrompt(getString(R.string.scan_prompt))
                    setBeepEnabled(false)
                    setOrientationLocked(false)
                },
            )
        }
        btnDisconnect.setOnClickListener { link.disconnect(null) }
    }

    // --- WiFi

    private fun connectWifi() {
        val text = etAddress.text?.toString().orEmpty()
        val parsed = WifiLink.parseAddress(text)
        if (parsed == null) {
            toast(R.string.msg_bad_address)
            return
        }
        prefs.edit().putString(KEY_LAST_ADDRESS, "${parsed.first}:${parsed.second}").apply()
        wifiLink.connect(parsed.first, parsed.second)
    }

    // --- Bluetooth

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
        btLink.connect(adapter, device)
    }

    /** The module name last reported by this PC, so the picker lists the PC under the student's name. */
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

    private fun connectedTextWifi(address: String): String {
        val name = labName ?: savedLabName("wifi:$address")
        return if (name != null) {
            getString(R.string.status_connected_named_wifi, name, address)
        } else {
            getString(R.string.status_connected_wifi, address)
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

    // --- shared by both links (main thread)

    private fun startingConnection(statusText: String) {
        wasConnected = false
        labName = null
        rxCtrl.setLength(0)
        rxInCtrl = false
        rxAtLineStart = true
        tvStatus.text = statusText
        btnDisconnect.isEnabled = true
    }

    private fun connectionUp(statusText: String) {
        wasConnected = true
        tvStatus.text = statusText
        btnDisconnect.isEnabled = true
        link.send("@hello ${Build.MODEL} ${BuildConfig.VERSION_NAME}\n")
        handler.removeCallbacks(heartbeat)
        handler.postDelayed(heartbeat, HEARTBEAT_MS)
        sendDistance(sliderDistance.value) // tell the PC where the slider already is
    }

    // BluetoothLink.Listener

    override fun onConnecting(device: BluetoothDevice) {
        startingConnection(getString(R.string.status_connecting, deviceName(device)))
    }

    override fun onConnected(device: BluetoothDevice) {
        connectionUp(connectedText(device))
    }

    // WifiLink.Listener

    override fun onConnecting(address: String) {
        startingConnection(getString(R.string.status_connecting, address))
    }

    override fun onConnected(address: String) {
        connectionUp(connectedTextWifi(address))
    }

    // both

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

    /** A control line from the PC without its leading '@': "name <module name>". */
    private fun handleControl(line: String) {
        val parts = line.trim().split(Regex("\\s+"), limit = 2)
        if (parts.firstOrNull() == "name") {
            val name = parts.getOrNull(1)?.trim()?.takeIf { it.isNotEmpty() }
            labName = name
            if (wifiMode) {
                val address = wifiLink.address ?: return
                prefs.edit().putString(KEY_LAB_NAME + "wifi:" + address, name).apply()
                if (link.isConnected) tvStatus.text = connectedTextWifi(address)
            } else {
                val device = btLink.device ?: return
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

    // ---- 4. Proximity beacon (Bluetooth front only) ----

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
        const val PREFS = "mpmc_phone"

        /** the front the student chose: [MODE_BLUETOOTH] or [MODE_WIFI]; absent = ask again */
        const val KEY_MODE = "mode"
        const val MODE_BLUETOOTH = "bluetooth"
        const val MODE_WIFI = "wifi"
        const val EXTRA_MODE = "edu.mpmc.arduinolab.phone.MODE"
        private const val KEY_LAST_DEVICE = "last_device"
        private const val KEY_LAST_ADDRESS = "last_address"
        private const val KEY_LAB_NAME = "hc05name_"
        private const val KEY_QUICK = "quick_"
        private val DEFAULT_QUICK = arrayOf("LED ON", "LED OFF", "1", "0", "A", "B")
        private const val TERMINAL_LIMIT = 4000
        private const val HEARTBEAT_MS = 2000L
        private const val DISTANCE_MIN_INTERVAL_MS = 200L
    }
}
