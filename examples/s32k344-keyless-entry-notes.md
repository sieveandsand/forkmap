# S32K344 keyless-entry design assumptions

This is an architecture example, not built firmware. Scores, recommendations and system-current
estimates are engineering judgments. Document evidence links to primary NXP publications and
identifies the relevant section. Sources were checked on 2026-11-16; supplier access is still
needed for restricted radio protocols, production software and exact orderable variants.

## Event-buffer reservations

The alternatives define these internal-RAM reservations, independently of the rest of the stack:

| Alternative                | Reservation | Definition                   |
| -------------------------- | ----------: | ---------------------------- |
| Bounded event ring         |      64 KiB | One fixed 65,536-byte ring   |
| Authenticated export queue |      16 KiB | One fixed 16,384-byte queue  |
| Large trace reserve        |     640 KiB | Ten fixed 65,536-byte blocks |

These are known design allocations, not measured application memory. The large reservation alone
cannot fit in the S32K344's 512 KB internal RAM described by NXP's
[S32K3xx data sheet, Rev. 14, Figure 9](https://www.nxp.com/docs/en/data-sheet/S32K3xx.pdf#page=7).
Usable application RAM is smaller after stack, drivers, security and other zonal functions;
TCM and SRAM placement must be checked rather than assuming one interchangeable heap.
Flash fit requires a linker map including boot/update layout and HSE-related reservations.

## Parked current

The 250, 600 and 15,000 uA figures are unconfirmed placeholders for battery-input current at
12 V, 25 °C, parked with no nearby key. They are not measurements or NXP guarantees. The target
is 500 uA for the access subsystem; the final vehicle allocation and temperature envelope remain
requirements to establish. MCU supply-pin current cannot be substituted for battery-input current.
Measure regulators, radio companions, transceivers, wake activity and leakage together, including
hot soak, low battery and adversarial wake traffic. A low nominal estimate does not prove compliance.

## Assurance

The feature has no assigned ASIL or certification result. Complete the vehicle item definition,
HARA, TARA, safety/security concepts, diagnostics authorization and emergency-egress analysis.
Validate relay and downgrade defenses, brownouts, stale authorization, revocation, secure updates,
provisioning and recovery. Do not equate a component qualification with system compliance.
