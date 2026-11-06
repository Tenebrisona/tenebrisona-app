import type { NetworkInterfaceInfo } from 'node:os'
import { expect, it } from 'vitest'
import { listLanAddresses } from './lan-addresses.js'

const card = (address: string, extra: Partial<NetworkInterfaceInfo> = {}) =>
  [{ address, netmask: '', family: 'IPv4', mac: '3c:52:82:00:00:01', internal: false, cidr: null, ...extra } as NetworkInterfaceInfo]

it('puts first the network that a phone most likely shares', () => {
  const addresses = listLanAddresses({
    'vEthernet (WSL)': card('172.29.0.1'),
    'Ethernet 2': card('192.168.56.1', { mac: '0a:00:27:00:00:0a' }),
    Tailscale: card('100.90.1.2'),
    tun0: card('10.8.0.2'),
    Corp: card('172.20.1.5'),
    Public: card('200.1.2.3'),
    Ethernet: card('10.0.0.7'),
    'Wi-Fi': [...card('fe80::1', { family: 'IPv6', scopeid: 1 } as Partial<NetworkInterfaceInfo>), ...card('192.168.0.12')],
    Loopback: card('127.0.0.1', { internal: true }),
    Unplugged: card('169.254.3.4')
  })
  expect(addresses.map(({ name }) => name)).toEqual([
    'Wi-Fi', 'Ethernet', 'Corp', 'Public', 'Ethernet 2', 'tun0', 'vEthernet (WSL)', 'Tailscale'
  ])
  expect(addresses[0]).toEqual({ address: '192.168.0.12', name: 'Wi-Fi' })
})

it('finds none without a network', () => {
  expect(listLanAddresses({ lo: card('127.0.0.1', { internal: true }) })).toEqual([])
})
