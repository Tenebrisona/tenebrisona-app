/** Loaded by Electron before the app: the pretend Discord of this computer has no certificate, and the voice always asks for wss. */
const net = require('node:net')
const tls = require('node:tls')

const connect = tls.connect
tls.connect = (options, ...rest) => (options?.host === '127.0.0.1' ? net.connect({ host: options.host, port: options.port }) : connect(options, ...rest))
