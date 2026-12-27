package edu.mpmc.arduinolab.phone

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import java.util.UUID

/**
 * Bluetooth LE beacon that the PC scans to estimate the phone's distance from
 * the received signal strength. Non-connectable, no timeout, highest TX power
 * so the estimate is as steady as a phone allows.
 *
 * Main data: flags + TX power + the 128-bit lab service UUID (no name, to fit
 * in 31 bytes). Scan response: the device name, so the PC can show which
 * phone it sees.
 */
class Advertiser(private val listener: Listener) {

    interface Listener {
        fun onAdvertisingStarted()
        fun onAdvertisingFailed(message: String)
    }

    var running = false
        private set

    private val mainHandler = Handler(Looper.getMainLooper())
    private var advertiser: BluetoothLeAdvertiser? = null
    private var includeName = true

    private val callback = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
            mainHandler.post {
                running = true
                listener.onAdvertisingStarted()
            }
        }

        override fun onStartFailure(errorCode: Int) {
            mainHandler.post {
                val le = advertiser
                if (errorCode == AdvertiseCallback.ADVERTISE_FAILED_DATA_TOO_LARGE && includeName && le != null) {
                    // A long phone name does not fit in the scan response: retry without it.
                    includeName = false
                    startWith(le)
                } else {
                    running = false
                    advertiser = null
                    listener.onAdvertisingFailed(describe(errorCode))
                }
            }
        }
    }

    /**
     * Starts advertising. Needs BLUETOOTH_ADVERTISE on Android 12+ and an
     * enabled adapter. Returns false when the phone cannot advertise at all.
     */
    @SuppressLint("MissingPermission")
    fun start(adapter: BluetoothAdapter?): Boolean {
        if (running) return true
        if (adapter == null || !adapter.isEnabled) return false
        val le = adapter.bluetoothLeAdvertiser ?: return false
        advertiser = le
        includeName = true
        startWith(le)
        return true
    }

    @SuppressLint("MissingPermission")
    private fun startWith(le: BluetoothLeAdvertiser) {
        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
            .setConnectable(false)
            .setTimeout(0)
            .build()
        val data = AdvertiseData.Builder()
            .setIncludeDeviceName(false)
            .setIncludeTxPowerLevel(true)
            .addServiceUuid(ParcelUuid(SERVICE_UUID))
            .build()
        val scanResponse = AdvertiseData.Builder()
            .setIncludeDeviceName(includeName)
            .build()
        try {
            le.startAdvertising(settings, data, scanResponse, callback)
        } catch (e: Exception) { // SecurityException, or IllegalStateException when Bluetooth went off
            running = false
            advertiser = null
            listener.onAdvertisingFailed(e.message ?: e.javaClass.simpleName)
        }
    }

    @SuppressLint("MissingPermission")
    fun stop() {
        val le = advertiser
        advertiser = null
        running = false
        if (le != null) {
            try {
                le.stopAdvertising(callback)
            } catch (ignored: Exception) {
            }
        }
    }

    private fun describe(code: Int): String = when (code) {
        AdvertiseCallback.ADVERTISE_FAILED_DATA_TOO_LARGE -> "data too large"
        AdvertiseCallback.ADVERTISE_FAILED_TOO_MANY_ADVERTISERS -> "too many advertisers"
        AdvertiseCallback.ADVERTISE_FAILED_ALREADY_STARTED -> "already started"
        AdvertiseCallback.ADVERTISE_FAILED_INTERNAL_ERROR -> "internal error"
        AdvertiseCallback.ADVERTISE_FAILED_FEATURE_UNSUPPORTED -> "feature unsupported"
        else -> "error $code"
    }

    companion object {
        /** The lab's 128-bit service UUID the PC scanner filters on. */
        val SERVICE_UUID: UUID = UUID.fromString("4d504d43-4c61-4b00-8000-000000000001")
    }
}
