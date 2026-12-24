# Dids PS4 host — local server

Serve this folder over LAN so a PS4 on the same network can reach the exploit
host by typing a URL into its Web Browser. Pure Python stdlib, no deps.

---

## One-time setup

1. **Install Python 3** (if `python --version` prints nothing):

   ```powershell
   winget install Python.Python.3.12
   ```

2. **Open Windows Firewall for port 9090** (run once, as Administrator):

   ```powershell
   netsh advfirewall firewall add rule name="Dids PS4 Host 9090" dir=in action=allow protocol=TCP localport=9090
   ```

   Or just let Windows prompt on first run and tick "Private networks".

3. **Put PC and PS4 on the same network.** Both on the same router / Wi-Fi,
   no VPN on the PC, no guest / isolated SSID on the PS4.

---

## Start the server

Pick one:

- **Double-click** `serve.bat`
- **PowerShell**:

  ```powershell
  .\serve.ps1
  ```

The banner prints your LAN IPv4 and the exact URLs to type into the PS4
browser, for example:

```
    http://192.168.1.42:9090/dids1405/
    http://192.168.1.42:9090/
```

Press `Ctrl+C` in the terminal to stop.

Options:

```powershell
.\serve.ps1 -Port 8080          # change port (also change the firewall rule)
.\serve.ps1 -BindAll            # bind every adapter (0.0.0.0) instead of LAN IP only
```

---

## On the PS4

1. **Settings → Network → Set Up Internet Connection** — confirm the console
   is on the same LAN as the PC. Note the PS4's IPv4 if you want it.
2. Open the **Web Browser** app.
3. Address bar → type the URL the banner printed, e.g.
   `http://192.168.1.42:9090/dids1405/`
4. Pick the payload (GoldHEN) and let autostart run, or press `start`.
5. Watch the log on `jb.html`.

Successful run on 14.05 shows the toast **GoldHEN Port by Dids Loaded**.

---

## DNS instead of a bare IP (optional, cleaner)

The PS4 lets you type a domain name in the browser if its DNS resolves it.
Two ways to give the server a friendly name without touching your router:

### Easiest — AdGuard Home / Pi-hole / router DNS override

Add one record on whichever LAN DNS the PS4 points at:

```
dids.local        A    192.168.1.42
```

Then on PS4 → Internet Settings → Custom → DNS → point Primary at that
resolver. PS4 browser URL becomes `http://dids.local:9090/dids1405/`.

### No router — host a tiny DNS resolver on this PC

Run this alongside `serve.ps1` (admin, so it can bind UDP 53):

```powershell
winget install Python.Python.3.12   # if missing
python -m pip install dnslib
python -c "from dnslib.server import DNSServer; from dnslib import RR; import dnslib; z = 'dids.local. 60 A 192.168.1.42'; DNSServer(dnslib.server.BaseResolver.__new__(type('R',(dnslib.server.BaseResolver,),{'resolve':lambda s,r,h: dnslib.DNSRecord(dnslib.DNSHeader(id=r.header.id,qr=1,aa=1,ra=1),q=r.q,a=RR.fromZone(z)[0])}))(), port=53, address='0.0.0.0').start()"
```

Then on PS4 → Internet Settings → Custom → DNS Primary → your PC's LAN IP.
PS4 browser URL: `http://dids.local:9090/dids1405/`

> Only run your own DNS on a network you control; replace the `192.168.1.42`
> in the one-liner above with the IP `serve.ps1` prints.

---

## Troubleshooting

- **"this site can't be reached"** on PS4 → Windows Firewall is blocking.
  Run the `netsh` line in step 2 above (as admin).
- **Banner shows a 169.254.x.x address** → no DHCP lease. Plug in Ethernet
  or join Wi-Fi first.
- **Banner shows a vEthernet / Hyper-V address** → PC has WSL/Hyper-V
  virtual adapters confusing adapter pick. Launch with `-BindAll` and use
  the PC's real LAN IP you can read from `ipconfig`.
- **PS4 browser immediately redirects to Sony's page** → DNS hijack by
  ISP or the PS4's custom DNS isn't set. Type the URL again including the
  `http://` prefix.
- **Chain comes up, kernel toast silent** on 14.05 → open `ps4debug-ng`
  on port 744, break on the dispatcher entry at goldhen table `0x33A8`,
  report the FW discriminator byte so I can cut a matching row.
