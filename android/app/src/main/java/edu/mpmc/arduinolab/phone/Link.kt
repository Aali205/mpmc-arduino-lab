package edu.mpmc.arduinolab.phone

/**
 * What the screen needs from a connection to the PC, whichever way it goes:
 * Bluetooth Classic ([BluetoothLink]) or the local WiFi network ([WifiLink]).
 * Both deliver their callbacks on the main thread and take these calls on it.
 */
interface Link {
    val isConnected: Boolean

    /** Queues raw text (UTF-8); returns false when not connected. */
    fun send(text: String): Boolean

    /** Sends [text] followed by a newline. */
    fun sendLine(text: String): Boolean = send(text + "\n")

    /** Closes the connection, or cancels a connection attempt; [reason] null = the user asked. */
    fun disconnect(reason: String?)
}
