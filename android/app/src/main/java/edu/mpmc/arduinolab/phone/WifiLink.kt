package edu.mpmc.arduinolab.phone

import android.os.Handler
import android.os.Looper
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CodingErrorAction
import java.util.concurrent.LinkedBlockingQueue

/**
 * One TCP connection from the phone to the PC lab over the local WiFi network
 * (the PC's 📱 panel opens the WiFi link and shows its address and a QR code).
 * The byte stream is the same as over Bluetooth. Same threading rules as
 * [BluetoothLink]: socket I/O on background threads, callbacks on the main
 * thread, [connect] / [disconnect] / [send] from the main thread.
 */
class WifiLink(private val listener: Listener) : Link {

    interface Listener {
        fun onConnecting(address: String)
        fun onConnected(address: String)

        /** Ends every attempt: refused, lost, or closed by the user ([reason] is null then). */
        fun onDisconnected(reason: String?)
        fun onReceived(text: String)
    }

    enum class State { DISCONNECTED, CONNECTING, CONNECTED }

    @Volatile
    var state: State = State.DISCONNECTED
        private set

    /** "host:port" of the current (or last) connection attempt. */
    var address: String? = null
        private set

    override val isConnected: Boolean
        get() = state == State.CONNECTED

    private val mainHandler = Handler(Looper.getMainLooper())
    private var socket: Socket? = null
    private var writerThread: Thread? = null

    @Volatile
    private var writeQueue: LinkedBlockingQueue<ByteArray>? = null

    /** Bumped on every connect / disconnect; callbacks from older attempts are dropped. */
    private var generation = 0

    /** Opens a TCP socket to [host]:[port] on a background thread. */
    fun connect(host: String, port: Int) {
        disconnect(null)
        val gen = ++generation
        val target = "$host:$port"
        state = State.CONNECTING
        address = target
        listener.onConnecting(target)

        Thread({
            val sock = Socket()
            try {
                sock.tcpNoDelay = true
                sock.keepAlive = true
                sock.connect(InetSocketAddress(host, port), CONNECT_TIMEOUT_MS)
            } catch (e: Exception) { // IOException, IllegalArgumentException (bad host)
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
        }, "wifi-connect").start()
    }

    private fun startIo(sock: Socket, gen: Int): Boolean {
        val input = try {
            sock.getInputStream()
        } catch (e: IOException) {
            fail(describe(e))
            return false
        }
        val output = try {
            sock.getOutputStream()
        } catch (e: IOException) {
            fail(describe(e))
            return false
        }
        val queue = LinkedBlockingQueue<ByteArray>()
        writeQueue = queue

        Thread({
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
        }, "wifi-reader").apply {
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
        }, "wifi-writer").apply {
            isDaemon = true
            start()
        }
        return true
    }

    override fun send(text: String): Boolean {
        if (state != State.CONNECTED) return false
        val queue = writeQueue ?: return false
        queue.offer(text.toByteArray(Charsets.UTF_8))
        return true
    }

    override fun disconnect(reason: String?) {
        val wasActive = state != State.DISCONNECTED
        generation++
        state = State.DISCONNECTED
        teardown()
        if (wasActive) listener.onDisconnected(reason)
    }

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
        val sock = socket
        socket = null
        // closing may block briefly on some stacks: never on the main thread
        if (sock != null) Thread({ closeQuietly(sock) }, "wifi-close").start()
    }

    private fun closeQuietly(sock: Socket) {
        try {
            sock.close()
        } catch (ignored: IOException) {
        }
    }

    private fun describe(e: Exception): String = e.message ?: e.javaClass.simpleName

    companion object {
        /** The port the PC's WiFi link listens on (src/main/wifiLink.ts). */
        const val DEFAULT_PORT = 7331
        private const val CONNECT_TIMEOUT_MS = 6000
        private val POISON = ByteArray(0)

        /**
         * "mpmc-lab://192.168.1.5:7331" (the PC's QR code), "192.168.1.5:7331" or
         * "192.168.1.5" → host and port; null when it is not an address.
         */
        fun parseAddress(text: String): Pair<String, Int>? {
            var s = text.trim()
            if (s.isEmpty()) return null
            s = s.removePrefix("mpmc-lab://").removePrefix("MPMC-LAB://").trimEnd('/')
            val colon = s.lastIndexOf(':')
            val host: String
            val port: Int
            if (colon > 0) {
                host = s.substring(0, colon).trim()
                port = s.substring(colon + 1).trim().toIntOrNull() ?: return null
            } else {
                host = s
                port = DEFAULT_PORT
            }
            if (host.isEmpty() || host.any { it.isWhitespace() } || port !in 1..65535) return null
            return host to port
        }
    }
}
