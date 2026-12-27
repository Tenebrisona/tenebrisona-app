/** The connection to Discord. */
import { WebSocketManager, WebSocketShardEvents } from '@discordjs/ws'
import { GatewayCloseCodes } from 'discord-api-types/v10'

/** Trying again does not help with these. */
const FATAL = new Map([
  [GatewayCloseCodes.AuthenticationFailed, 'Discord refused the token. Make another one in the Developer Portal, in Bot > Reset Token.'],
  [GatewayCloseCodes.InvalidIntents, 'Discord refused the intents.'],
  [GatewayCloseCodes.DisallowedIntents, 'Turn on Server Members Intent in the Developer Portal, in Bot, or start without --with-members (ARCHIVIST_MEMBERS_INTENT).']
])

/**
 * In @discordjs/ws 2, Ready gives `(data, shardId)` and Dispatch gives `(payload, shardId)`, without a wrapper.
 * A handler that fails is only logged: the bot stays up.
 */
export function wireGatewayManager(manager, { onReady, onDispatch, onWarning = () => {}, onFatal = () => {} }) {
  const guard = (name, handler) => async (...args) => {
    try {
      await handler(...args)
    } catch (error) {
      onWarning(`${name} failed:`, error?.message ?? error)
    }
  }
  // Without a listener, an error of the socket would end the process. The connection tries again by itself
  manager.on(WebSocketShardEvents.SocketError, (error) => onWarning('Socket:', error?.message ?? error))
  manager.on(WebSocketShardEvents.Error, (error) => onWarning('Gateway:', error?.message ?? error))
  manager.on(WebSocketShardEvents.Closed, (code) => {
    if (FATAL.has(code)) onFatal(FATAL.get(code))
  })
  manager.on(WebSocketShardEvents.Ready, guard('Ready', onReady))
  manager.on(WebSocketShardEvents.Dispatch, guard('Dispatch', onDispatch))
}

export function createGateway({ token, rest, intents, ...handlers }) {
  let isClosing = false
  let session = null
  const manager = new WebSocketManager({
    token, rest, intents,
    shardCount: 1,
    // Asked before each connection. `destroy` does not reach a shard that waits to try again (docs/adr/0006):
    // this answer never comes, and the shard stops here
    retrieveSessionInfo: () => (isClosing ? new Promise(() => {}) : session),
    updateSessionInfo: (_shard, info) => {
      session = info
    }
  })
  wireGatewayManager(manager, handlers)
  return {
    connect: () => manager.connect(),
    async close() {
      isClosing = true
      // It fails when it was not connected
      await manager.destroy({ reason: 'Archivist shutdown' }).catch(() => {})
    }
  }
}
