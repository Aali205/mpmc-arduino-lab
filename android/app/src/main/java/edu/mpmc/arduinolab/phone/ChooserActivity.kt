package edu.mpmc.arduinolab.phone

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.appcompat.app.AppCompatActivity

/**
 * The first screen: "How is the Arduino connected, WiFi or Bluetooth?" Each
 * answer opens [MainActivity] in its own front (colours, connection card,
 * bench module). The answer is remembered; the lab screen's "Change
 * connection" button comes back here.
 */
class ChooserActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
        val remembered = prefs.getString(MainActivity.KEY_MODE, null)
        if (remembered != null && !intent.getBooleanExtra(EXTRA_FORCE, false)) {
            open(remembered)
            return
        }
        setContentView(R.layout.activity_chooser)
        findViewById<View>(R.id.cardBluetooth).setOnClickListener { choose(MainActivity.MODE_BLUETOOTH) }
        findViewById<View>(R.id.cardWifi).setOnClickListener { choose(MainActivity.MODE_WIFI) }
    }

    private fun choose(mode: String) {
        getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE).edit().putString(MainActivity.KEY_MODE, mode).apply()
        open(mode)
    }

    private fun open(mode: String) {
        startActivity(Intent(this, MainActivity::class.java).putExtra(MainActivity.EXTRA_MODE, mode))
        finish()
    }

    companion object {
        /** show the chooser even when a front is remembered ("Change connection") */
        const val EXTRA_FORCE = "edu.mpmc.arduinolab.phone.FORCE_CHOOSER"
    }
}
