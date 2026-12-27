package edu.mpmc.arduinolab.phone

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothSocket
import android.os.Handler
import android.os.Looper
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CodingErrorAction
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue

/**
 * One Bluetooth Classic (SPP / RFCOMM) connection from the phone to the PC.
 *
 * All socket I/O runs on background threads: a connect thread, a reader
 * thread and a writer thread that drains a queue. Every [Listener] callback
 * is delivered on the main thread, and [connect] / [disconnect] / [send]
 * must be called from the main thread.
 */
class BluetoothLink(private val listener: Listener) {

    interface Listener {
        fun onConnecting(device: BluetoothDevice)
        fun onConnected(device: BluetoothDevice)

        /** Ends every attempt: refused, lost, or closed by the user ([reason] is null then). */
        fun onDisconnected(reason: String?)
        fun onReceived(text: String)
    }

    enum class State { DISCONNECTED, CONNECTING, CONNECTED }

    @Volatile
    var state: State = State.DISCONNECTED
        private set

    /** The device of the current (or last) connection attempt. */
    var device: BluetoothDevice? = null
        private set

    val isConnected: Boolean
        get() = state == State.CONNECTED

    private val mainHandler = Handler(Looper.getMainLooper())
    private var socket: BluetoothSocket? = null
    private var writerThread: Thread? = null

    /** The writer's queue; a fresh one per connection so a stale writer never steals bytes. */
    @Volatile
    private var writeQueue: LinkedBlockingQueue<ByteArray>? = null

    /** Bumped on every connect / disconnect; callbacks from older attempts are dropped. */
    private var generation = 0

    /**
     * Opens an RFCOMM socket to [target] on a background thread. The caller
     * must hold BLUETOOTH_CONNECT (Android 12+) and the adapter must be on.
     */
    @SuppressLint("MissingPermission")
    fun connect(adapter: BluetoothAdapter, target: BluetoothDevice) {
        disconnect(null)
        val gen = ++generation
        state = State.CONNECTING
        device = target
        listener.onConnecting(target)

        Thread({
            // Discovery slows RFCOMM connects down a lot; stop it first.
            try {
                adapter.cancelDiscovery()
            } catch (ignored: SecurityException) {
            }
            val sock = try {
                target.createRfcommSocketToServiceRecord(SPP_UUID)
            } catch (e: Exception) { // IOException or SecurityException
                mainHandler.post { if (gen == generation) fail(describe(e)) }
                return@Thread
            }
            try {
                sock.connect()
            } catch (e: Exception) {
                closeQuietly(sock)
                mainHandler.post { if (gen == generation) fail(describe(e)) }
                return@Thread
            }
            mainHandler.post {
                if (gen != generation) {
                    closeQuietly(sock) // the user cancelled while we were connecting
                    return@post
                }
                socket = sock
                state = State.CONNECTED
                if (startIo(sock, gen)) listener.onConnected(target)
            }
        }, "bt-connect").start()
    }

    /** Starts the reader and writer threads; returns false (and fails) if the socket is unusable. */
    private fun startIo(sock: BluetoothSocket, gen: Int): Boolean {
        val input = try {
            sock.inputStream
        } catch (e: IOException) {
            fail(describe(e))
            return false
        }
        val output = try {
            sock.outputStream
        } catch (e: IOException) {
            fail(describe(e))
            return false
        }
        val queue = LinkedBlockingQueue<ByteArray>()
        writeQueue = queue

        Thread({
            // Streaming UTF-8 decoder: a multi-byte character split across two
            // reads is kept until its remaining bytes arrive.
            val decoder = Charsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPLACE)
                .onUnmappableCharacter(CodingErrorAction.REPLACE)
            val raw = ByteArray(1024)
            val pending = ByteBuffer.allocate(raw.size + 8)
            val chars = CharBuffer.allocate(raw.size + 8)
            try {
                while (true) {
                    val n = input.read(raw)
                    if (n < 0) break
                    pending.put(raw, 0, n)
                    pending.flip()
                    decoder.decode(pending, chars, false)
                    pending.compact()
                    chars.flip()
                    if (chars.hasRemaining()) {
                        val text = chars.toString()
                        mainHandler.post { if (gen == generation) listener.onReceived(text) }
                    }
                    chars.clear()
                }
                mainHandler.post { if (gen == generation) fail("closed by the PC") }
            } catch (e: IOException) {
                mainHandler.post { if (gen == generation) fail(describe(e)) }
            }
        }, "bt-reader").apply {
            isDaemon = true
            start()
        }

        writerThread = Thread({
            try {
                while (true) {
                    val chunk = queue.take()
                    if (chunk === POISON) break
                    output.write(chunk)
                    output.flush()
                }
            } catch (ignored: InterruptedException) {
                // disconnect() interrupted us
            } catch (e: IOException) {
                mainHandler.post { if (gen == generation) fail(describe(e)) }
            }
        }, "bt-writer").apply {
            isDaemon = true
            start()
        }
        return true
    }

    /** Queues raw text (UTF-8); returns false when not connected. */
    fun send(text: String): Boolean {
        if (state != State.CONNECTED) return false
        val queue = writeQueue ?: return false
        queue.offer(text.toByteArray(Charsets.UTF_8))
        return true
    }

    /** Sends [text] followed by a newline. */
    fun sendLine(text: String): Boolean = send(text + "\n")

    /** Closes the connection, or cancels a connection attempt. */
    fun disconnect(reason: String?) {
        val wasActive = state != State.DISCONNECTED
        generation++
        state = State.DISCONNECTED
        teardown()
        if (wasActive) listener.onDisconnected(reason)
    }

    /** Main thread; called by the I/O threads of the current generation. */
    private fun fail(reason: String) {
        if (state == State.DISCONNECTED) return
        generation++
        state = State.DISCONNECTED
        teardown()
        listener.onDisconnected(reason)
    }

    private fun teardown() {
        writeQueue?.offer(POISON)
        writeQueue = null
        writerThread?.interrupt()
        writerThread = null
        // Closing the socket unblocks the reader thread's read().
        socket?.let { closeQuietly(it) }
        socket = null
    }

    private fun closeQuietly(sock: BluetoothSocket) {
        try {
            sock.close()
        } catch (ignored: IOException) {
        }
    }

    private fun describe(e: Exception): String = e.message ?: e.javaClass.simpleName

    companion object {
        /** Standard Serial Port Profile UUID. */
        val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
        private val POISON = ByteArray(0)
    }
}
