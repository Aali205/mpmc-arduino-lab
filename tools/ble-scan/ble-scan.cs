// ble-scan: prints the signal strength of the MPMC phone beacon, one line per advertisement.
//
// The lab app runs this on Windows instead of Web Bluetooth: no device chooser, no
// click, and it starts the moment an experiment asks for the phone's distance.
//
//   ble-scan.exe [service-uuid]
//
// Output (stdout, one line each, tab separated):
//   <rssi dBm>\t<address hex>\t<name>     an advertisement or scan response of a
//                                         device that advertises the service UUID
//   #status <Created|Started|Stopping|Stopped|Aborted>
//   #error <message>                      the watcher cannot run (no adapter, Bluetooth off)
// Exits when stdin closes (the lab app closes it) or the watcher aborts (exit code 2).
//
// Build: tools\ble-scan\build.ps1 (the .NET Framework C# compiler that ships with Windows).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.Advertisement;

static class Program
{
    static int Main(string[] args)
    {
        // never a "has stopped working" dialog (it would hang a machine without Bluetooth): report and leave
        AppDomain.CurrentDomain.UnhandledException += (s, e) =>
        {
            Console.WriteLine("#error " + (e.ExceptionObject is Exception ? ((Exception)e.ExceptionObject).Message : "crash"));
            Console.Out.Flush();
            Environment.Exit(2);
        };
        try
        {
            return Run(args);
        }
        catch (Exception ex)
        {
            Console.WriteLine("#error " + ex.Message);
            Console.Out.Flush();
            return 2;
        }
    }

    static int Run(string[] args)
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8; // phone names in Arabic travel intact
        var uuid = args.Length > 0 ? args[0] : "4d504d43-4c61-4b00-8000-000000000001";
        Guid service;
        if (!Guid.TryParse(uuid, out service))
        {
            Console.WriteLine("#error bad service uuid");
            return 1;
        }
        // a PC without a Bluetooth LE radio: say so at once instead of waiting for a watcher that never starts
        BluetoothAdapter adapter = null;
        try
        {
            var op = BluetoothAdapter.GetDefaultAsync();
            var deadline = DateTime.Now.AddSeconds(5);
            while (op.Status == Windows.Foundation.AsyncStatus.Started && DateTime.Now < deadline) Thread.Sleep(50);
            if (op.Status == Windows.Foundation.AsyncStatus.Completed) adapter = op.GetResults();
        }
        catch (Exception) { }
        if (adapter == null || !adapter.IsLowEnergySupported)
        {
            Console.WriteLine("#error no Bluetooth LE adapter");
            return 2;
        }
        var beacons = new HashSet<ulong>();          // addresses seen with our service UUID
        var names = new Dictionary<ulong, string>(); // their names (from the scan response)
        var aborted = new ManualResetEvent(false);
        var sync = new object();
        var w = new BluetoothLEAdvertisementWatcher();
        w.ScanningMode = BluetoothLEScanningMode.Active; // ask for the scan response (the name)
        w.Received += (s, e) =>
        {
            lock (sync)
            {
                var addr = e.BluetoothAddress;
                var adv = e.Advertisement;
                if (adv.ServiceUuids.Contains(service)) beacons.Add(addr);
                if (!beacons.Contains(addr)) return;
                if (!string.IsNullOrEmpty(adv.LocalName)) names[addr] = adv.LocalName;
                string name;
                names.TryGetValue(addr, out name);
                Console.WriteLine(e.RawSignalStrengthInDBm + "\t" + addr.ToString("X12") + "\t" + (name ?? ""));
                Console.Out.Flush();
            }
        };
        w.Stopped += (s, e) =>
        {
            lock (sync)
            {
                Console.WriteLine("#status " + w.Status + (e.Error != Windows.Devices.Bluetooth.BluetoothError.Success ? " " + e.Error : ""));
                Console.Out.Flush();
            }
            if (w.Status == BluetoothLEAdvertisementWatcherStatus.Aborted) aborted.Set();
        };
        try
        {
            w.Start();
        }
        catch (Exception ex)
        {
            Console.WriteLine("#error " + ex.Message);
            return 2;
        }
        lock (sync) { Console.WriteLine("#status " + w.Status); Console.Out.Flush(); }
        // run until the parent closes stdin, or Bluetooth goes away
        var stdinClosed = new ManualResetEvent(false);
        var reader = new Thread(() => { while (Console.In.ReadLine() != null) { } stdinClosed.Set(); });
        reader.IsBackground = true;
        reader.Start();
        var which = WaitHandle.WaitAny(new WaitHandle[] { stdinClosed, aborted });
        if (which == 1)
        {
            Console.WriteLine("#error Bluetooth is off or not available");
            return 2;
        }
        // leave even if Stop() hangs
        var leave = new Thread(() => { Thread.Sleep(2000); Environment.Exit(0); });
        leave.IsBackground = true;
        leave.Start();
        w.Stop();
        Thread.Sleep(100);
        return 0;
    }
}
