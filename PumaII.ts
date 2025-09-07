// PumaII.ts
import usb, { Interface, OutEndpoint, InEndpoint, Endpoint, Device } from "usb";
import { readFileSync } from "fs";

// === USB Device ===
// Vendor: 0x0F0B  Product: 0x0003  BCD: 0x0100
// Manufacturer: (unknown)  Product: (unknown)  Serial: (none)
// Configurations reported: 1

/**
 * PumaII
 *
 * Lightweight helper class for interacting with a GCC / Puma II USB cutter/printer.
 *
 * Public methods (async):
 *  - listDevices() / findVidPid(): list connected USB devices and print Vendor/Product and strings
 *  - inspect(): print detailed information about the Puma II device (throws if not found)
 *  - send(hpgl?: string): send an HPGL payload to the Puma II; if omitted, the class will
 *      read `process.argv[2]` or fall back to a small default demo payload.
 *
 * Usage example:
 *  import { PumaII } from './PumaII';
 *  const p = new PumaII();
 *  await p.listDevices();        // prints connected devices (VID/PID)
 *  await p.inspect();            // inspect Puma II (throws if not present)
 *  await p.send('IN;SP1;...');   // send HPGL directly
 *
 * Notes:
 *  - Methods are async and will throw on error; callers should catch and handle rejections.
 *  - This module uses the native 'usb' package; ensure it is installed and built for your Node runtime.
 */
export class PumaII {
  static readonly VID = 0x0f0b;
  static readonly PID = 0x0003;

  private toHex(n: number, pad = 4) {
    return "0x" + n.toString(16).toUpperCase().padStart(pad, "0");
  }

  private className(c: number) {
    const map: Record<number, string> = {
      0x00: "Defined at interface",
      0x01: "Audio",
      0x02: "Communications (CDC)",
      0x03: "HID",
      0x05: "Physical",
      0x06: "Image",
      0x07: "Printer",
      0x08: "Mass Storage",
      0x09: "Hub",
      0x0a: "CDC-Data",
      0x0b: "Smart Card",
      0x0d: "Content Security",
      0x0e: "Video",
      0x0f: "Personal Healthcare",
      0x10: "Audio/Video",
      0x11: "Billboard",
      0x12: "USB Type-C Bridge",
      0xdc: "Diagnostic",
      0xe0: "Wireless",
      0xef: "Misc",
      0xfe: "App Specific",
      0xff: "Vendor Specific",
    };
    return map[c] ?? `0x${c.toString(16)}`;
  }

  private epTypeName(t: number) {
    switch (t) {
      case 0: return "control";
      case 1: return "isochronous";
      case 2: return "bulk";
      case 3: return "interrupt";
      default: return `type(${t})`;
    }
  }

  private getStringDescriptor(dev: Device, index: number): Promise<string> {
    return new Promise((resolve) => {
      if (!index) return resolve("");
      try {
        dev.getStringDescriptor(index, (err, str) => resolve(err ? "" : str ?? ""));
      } catch (_) {
        resolve("");
      }
    });
  }

  // Alias to match user's request
  async findVidPid(): Promise<void> {
    await this.listDevices();
  }

  async listDevices(): Promise<void> {
    const list = usb.getDeviceList();
    if (!list || list.length === 0) {
      console.log("No USB devices found.");
      return;
    }

    for (const dev of list) {
      const dd = dev.deviceDescriptor;
      const [mfg, prod, serial] = await Promise.all([
        this.getStringDescriptor(dev, dd.iManufacturer),
        this.getStringDescriptor(dev, dd.iProduct),
        this.getStringDescriptor(dev, dd.iSerialNumber),
      ]);

      console.log("---");
      console.log(`Bus ${dev.busNumber} Addr ${dev.deviceAddress}  Vendor: ${this.toHex(dd.idVendor)}  Product: ${this.toHex(dd.idProduct)}`);
      console.log(`  Manufacturer: ${mfg || "(unknown)"}  Product: ${prod || "(unknown)"}  Serial: ${serial || "(none)"}`);
    }
  }

  async inspect(): Promise<void> {
    const dev = usb.findByIds(PumaII.VID, PumaII.PID);
    if (!dev) throw new Error(`Device not found: VID=${this.toHex(PumaII.VID)} PID=${this.toHex(PumaII.PID)}`);

    const dd = dev.deviceDescriptor;
    const [mfg, prod, serial] = await Promise.all([
      this.getStringDescriptor(dev, dd.iManufacturer),
      this.getStringDescriptor(dev, dd.iProduct),
      this.getStringDescriptor(dev, dd.iSerialNumber),
    ]);

    console.log("=== USB Device ===");
    console.log(`Vendor: ${this.toHex(dd.idVendor)}  Product: ${this.toHex(dd.idProduct)}  BCD: ${this.toHex(dd.bcdDevice, 4)}`);
    console.log(`Manufacturer: ${mfg || "(unknown)"}  Product: ${prod || "(unknown)"}  Serial: ${serial || "(none)"}`);
    console.log(`Configurations reported: ${dev.allConfigDescriptors?.length ?? 1}\n`);

    dev.open();

    const interfaces = dev.interfaces as Interface[] | undefined;
    if (!interfaces || interfaces.length === 0) {
      console.log("No interfaces found (device might require a different configuration or alt-setting).");
      try { dev.close(); } catch {}
      return;
    }

    for (const iface of interfaces) {
      const d = iface.descriptor;
      console.log(
        `Interface #${iface.interfaceNumber}  altSetting=${iface.altSetting}  class=${this.className(d.bInterfaceClass)} (${this.toHex(d.bInterfaceClass, 2)})  ` +
        `subclass=${this.toHex(d.bInterfaceSubClass, 2)}  protocol=${this.toHex(d.bInterfaceProtocol, 2)}`
      );

      if (iface.endpoints.length === 0) {
        console.log("  (no endpoints exposed in this alt setting)");
      } else {
        for (const ep of iface.endpoints as Endpoint[]) {
          const dir = ep.direction; // "in" | "out"
          const addrHex = "0x" + (ep.address & 0xff).toString(16).toUpperCase().padStart(2, "0");
          const type = this.epTypeName(ep.transferType);
          const maxPacket = (ep as any).descriptor?.wMaxPacketSize ?? "?";
          console.log(`  Endpoint ${addrHex}  dir=${dir}  type=${type}  wMaxPacketSize=${maxPacket}`);
        }
      }
      console.log("");
    }

    try { dev.close(); } catch {}
  }

  async send(hpgl?: string, config?: { speed?: number; pressure?: number; stopAfterCut?: boolean }): Promise<void> {
    const DEFAULT_HPGL = "IN;SP1;PU0,0;PD1000,0,1000,1000,0,1000,0,0;PU;";
    const payload = hpgl ?? (() => {
      const path = process.argv[2];
      if (!path) return DEFAULT_HPGL;
      return readFileSync(path, "utf8");
    })();

    // Inject R90 after IN and apply simple config commands
    const finalPayload = this.applyConfigToHpgl(payload, config);

    const dev = usb.findByIds(PumaII.VID, PumaII.PID);
    if (!dev) throw new Error("Device not found");

    dev.open();

    const iface: Interface = dev.interface(0);

    if (typeof iface.isKernelDriverActive === "function" && iface.isKernelDriverActive()) {
      try { iface.detachKernelDriver(); } catch {}
    }

    iface.claim();

    const out02 = iface.endpoints.find((e): e is OutEndpoint => e.direction === "out" && (e.address & 0xff) === 0x02);
    const in82 = iface.endpoints.find((e): e is InEndpoint => e.direction === "in" && (e.address & 0xff) === 0x82);

    if (!out02) {
      try { iface.release(true, () => {}); } catch {}
      try { dev.close(); } catch {}
      throw new Error("Bulk OUT endpoint 0x02 not found");
    }

    if (in82) {
      in82.startPoll(1, 64);
      in82.on("data", (buf) => {
        process.stdout.write(`[IN 0x82] ${buf.toString("utf8")}\n`);
      });
      in82.on("error", (err) => {
        console.warn("IN endpoint error:", err?.message || err);
      });
    }

  const data = Buffer.from(finalPayload, "ascii");
    const CHUNK = 64;

    for (let i = 0; i < data.length; i += CHUNK) {
      const slice = data.subarray(i, i + CHUNK);
      await new Promise<void>((resolve, reject) => {
        out02.transfer(slice, (err) => (err ? reject(err) : resolve()));
      });
    }

    console.log("HPGL sent.");

    await new Promise((r) => setTimeout(r, 200));
    await new Promise<void>((resolve) => {
      iface.release(true, () => {
        try { dev.close(); } catch {}
        resolve();
      });
    });
  }

  // Insert R90 after first IN; if no IN present, prepend IN;R90;
  private applyConfigToHpgl(hpgl: string, config?: { speed?: number; pressure?: number; stopAfterCut?: boolean }): string {
    let out = hpgl;

    // Ensure IN exists and R90 follows it
    const inMatch = /(^|;)IN(;|$)/i.exec(out);
    if (inMatch) {
      // replace first IN occurrence with IN;R90 if R90 not already after
      out = out.replace(/(^|;)IN(;|$)/i, (m) => {
        // if R90 already present nearby, keep as-is
        if (/R90/i.test(out)) return m;
        return m.endsWith(';') ? `${m}R90;` : `${m}R90;`;
      });
    } else {
      out = `IN;R90;${out}`;
    }

    // Apply speed/pressure as generic HPGL pseudo-commands if provided.
    // Note: exact commands vary by device; using 'VS' for velocity and 'PW' for pressure as placeholders.
    const parts: string[] = [];
    if (typeof config?.speed === 'number') parts.push(`VS${Math.round(config.speed)}`);
    if (typeof config?.pressure === 'number') parts.push(`PW${Math.round(config.pressure)}`);
    if (parts.length) {
      out = `IN;${parts.join(';')};` + out.replace(/^IN;?/i, '');
    }

    // If stopAfterCut is explicitly false, append a feed-to-end (PU;) placeholder
    if (config && config.stopAfterCut === false) {
      // append a pen-up / move-to-end suggestion; device-specific
      out = out.trim();
      if (!out.endsWith(';')) out += ';';
      out += 'PU;';
    }

    return out;
  }
}

export default PumaII;