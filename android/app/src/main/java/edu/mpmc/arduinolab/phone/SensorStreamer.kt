package edu.mpmc.arduinolab.phone

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import java.util.Locale
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * Reads the accelerometer, gyroscope, ambient light sensor and microphone
 * level and publishes one [Sample] ten times per second on the main thread.
 *
 * Sensor callbacks arrive on the main thread. The microphone is read on its
 * own thread and only writes a single volatile number. A sensor the phone
 * does not have, or a denied microphone permission, simply reads 0.
 */
class SensorStreamer(context: Context, private val onSample: (Sample) -> Unit) : SensorEventListener {

    /** One snapshot of every value, already in the units the PC expects. */
    data class Sample(
        val ax: Float, val ay: Float, val az: Float, // g
        val gx: Float, val gy: Float, val gz: Float, // degrees per second
        val lux: Float,                               // lux
        val db: Float,                                // microphone level, 0..100
    ) {
        /** `@sens ax ay az gx gy gz lux db` with two decimals, '.' as separator, newline-terminated. */
        fun toLine(): String = String.format(
            Locale.US,
            "@sens %.2f %.2f %.2f %.2f %.2f %.2f %.2f %.2f\n",
            ax, ay, az, gx, gy, gz, lux, db,
        )
    }

    private val appContext = context.applicationContext
    private val sensorManager = appContext.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val handler = Handler(Looper.getMainLooper())

    private val accel = FloatArray(3)
    private val gyro = FloatArray(3)
    private var lux = 0f

    @Volatile
    private var micLevel = 0f

    @Volatile
    private var micRunning = false

    var running = false
        private set

    /** True while the microphone thread runs (false when the permission is missing). */
    var micActive = false
        private set

    private val tick = object : Runnable {
        override fun run() {
            if (!running) return
            onSample(current())
            handler.postDelayed(this, PERIOD_MS)
        }
    }

    fun current(): Sample =
        Sample(accel[0], accel[1], accel[2], gyro[0], gyro[1], gyro[2], lux, micLevel)

    fun start() {
        if (running) return
        running = true
        register(Sensor.TYPE_ACCELEROMETER)
        register(Sensor.TYPE_GYROSCOPE)
        register(Sensor.TYPE_LIGHT)
        startMic()
        handler.post(tick)
    }

    fun stop() {
        if (!running) return
        running = false
        handler.removeCallbacks(tick)
        sensorManager.unregisterListener(this)
        stopMic()
    }

    /** Call after the user grants RECORD_AUDIO so the microphone joins a running stream. */
    fun refreshMic() {
        if (running && !micActive) startMic()
    }

    private fun register(type: Int) {
        val sensor = sensorManager.getDefaultSensor(type) ?: return
        sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME)
    }

    override fun onSensorChanged(event: SensorEvent) {
        val v = event.values
        when (event.sensor.type) {
            Sensor.TYPE_ACCELEROMETER -> {
                // m/s^2 -> g
                accel[0] = v[0] / SensorManager.STANDARD_GRAVITY
                accel[1] = v[1] / SensorManager.STANDARD_GRAVITY
                accel[2] = v[2] / SensorManager.STANDARD_GRAVITY
            }
            Sensor.TYPE_GYROSCOPE -> {
                // rad/s -> deg/s
                gyro[0] = v[0] * RAD_TO_DEG
                gyro[1] = v[1] * RAD_TO_DEG
                gyro[2] = v[2] * RAD_TO_DEG
            }
            Sensor.TYPE_LIGHT -> lux = v[0]
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {
        // not needed
    }

    private fun hasMicPermission(): Boolean =
        ContextCompat.checkSelfPermission(appContext, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission") // checked in hasMicPermission()
    private fun startMic() {
        if (micActive || !hasMicPermission()) return
        val minBuf = AudioRecord.getMinBufferSize(
            SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT,
        )
        if (minBuf <= 0) return
        val record = try {
            AudioRecord(
                MediaRecorder.AudioSource.MIC,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                maxOf(minBuf, SAMPLE_RATE / 5 * 2), // at least 200 ms of 16-bit samples
            )
        } catch (e: Exception) { // SecurityException, IllegalArgumentException
            return
        }
        if (record.state != AudioRecord.STATE_INITIALIZED) {
            record.release()
            return
        }
        micActive = true
        micRunning = true
        Thread({
            val buf = ShortArray(SAMPLE_RATE / 10) // 100 ms per RMS window
            try {
                record.startRecording()
                while (micRunning) {
                    val n = record.read(buf, 0, buf.size)
                    if (n < 0) break
                    if (n == 0) continue
                    var sum = 0.0
                    for (i in 0 until n) {
                        val s = buf[i].toDouble()
                        sum += s * s
                    }
                    micLevel = toLevel(sqrt(sum / n))
                }
            } catch (e: Exception) {
                // IllegalStateException if the recorder dies under us: level falls back to 0
            } finally {
                try {
                    record.stop()
                } catch (ignored: IllegalStateException) {
                }
                record.release()
                micLevel = 0f
            }
        }, "mic-level").apply {
            isDaemon = true
            start()
        }
    }

    private fun stopMic() {
        // The thread sees the flag within one 100 ms read and releases the recorder.
        micRunning = false
        micActive = false
    }

    /**
     * Maps the RMS of 16-bit samples to 0..100. 20*log10(rms) is about 25 dB
     * in a quiet lab (RMS 10..20 counts) and about 86 dB for a clap next to
     * the phone (RMS near 20000 counts); that span is stretched to 0..100.
     */
    private fun toLevel(rms: Double): Float {
        if (rms < 1.0) return 0f
        val db = 20.0 * log10(rms)
        val level = (db - QUIET_DB) / (LOUD_DB - QUIET_DB) * 100.0
        return level.coerceIn(0.0, 100.0).toFloat()
    }

    companion object {
        const val PERIOD_MS = 100L
        private const val SAMPLE_RATE = 16_000
        private const val RAD_TO_DEG = 57.2958f
        private const val QUIET_DB = 25.0
        private const val LOUD_DB = 86.0
    }
}
