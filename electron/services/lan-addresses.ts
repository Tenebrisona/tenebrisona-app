import { networkInterfaces } from 'node:os'
import type { NetworkInterfaceInfo } from 'node:os'
import type { LanAddress } from '../../src/shared/types/whisper.types.js'

/** Networks between the computer and its virtual machines, or a VPN: a phone on the Wi-Fi is not there. */
const VIRTUAL_NAME =
  /vethernet|wsl|virtualbox|vbox|vmware|vmnet|hyper-?v|docker|podman|^br-|^virbr|^veth|tailscale|zerotier|^zt|wireguard|^wg\d|hamachi|radmin|nordlynx|vpn|\bu?tun\d*\b|\btap\d*\b/i
/** VirtualBox, VMware and Hyper-V. Windows may call their cards just "Ethernet 2". */
const VIRTUAL_MAC = /^(0a:00:27|08:00:27|00:50:56|00:0c:29|00:15:5d)/i

const RANGES = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./]

function rank(address: string): number {
  const range = RANGES.findIndex((range) => range.test(address))
  return range === -1 ? RANGES.length : range
}

/** Where a phone may find this computer, the most likely first. */
export function listLanAddresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): LanAddress[] {
  return Object.entries(interfaces)
    .flatMap(([name, infos]) => (infos ?? []).map((info) => ({ name, info })))
    // 169.254 is what a card gives itself when it found no network
    .filter(({ info }) => info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.'))
    .map(({ name, info: { address, mac } }) => ({
      name,
      address,
      order: rank(address) + (VIRTUAL_NAME.test(name) || VIRTUAL_MAC.test(mac) ? 10 : 0)
    }))
    .sort((a, b) => a.order - b.order)
    .map(({ name, address }) => ({ address, name }))
}
