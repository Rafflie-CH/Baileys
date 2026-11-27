const c = code => s => '\x1b[' + code + 'm' + s + '\x1b[0m'
const bold = code => s => '\x1b[1;' + code + 'm' + s + '\x1b[0m'

const chalk = {
	redBright: c(91),
	yellowBright: c(93),
	greenBright: Object.assign(c(92), { bold: bold(92) }),
	cyanBright: c(96),
	blueBright: c(94),
	magentaBright: Object.assign(c(95), { bold: bold(95) }),
	whiteBright: c(97),
	gray: c(90)
}

import { DEFAULT_CONNECTION_CONFIG } from './defaults.js'
import { makeCommunitiesSocket } from './socket/business-communities.js'
import { makeMessageBuilderSocket } from './socket/socket-builder.js'
import { applyPerformanceMode } from './foundation/performance.js'

const rainbow = (text) => {
	const colors = [
		chalk.redBright,
		chalk.yellowBright,
		chalk.greenBright,
		chalk.cyanBright,
		chalk.blueBright,
		chalk.magentaBright
	]
	return text
		.split('')
		.map((char, i) => colors[i % colors.length](char))
		.join('')
}

console.log(chalk.magentaBright.bold('\n╔══════════════════════════════════════════════╗'))
console.log(
	chalk.magentaBright.bold('║') +
	rainbow('              ✨ DanuZz Baileyz ✨            ') +
	chalk.magentaBright.bold('║')
)
console.log(chalk.magentaBright.bold('╚══════════════════════════════════════════════╝\n'))

console.log(rainbow('      Hi, thank you for using my modified Baileys ^-^      \n'))

console.log(chalk.cyanBright('👨‍💻 Developer: ') + chalk.greenBright.bold('@DanuZz'))
console.log(chalk.gray('═'.repeat(54)))

const latestUpdate = new Date('2026-11-26')
console.log(
	chalk.yellowBright('🆕 Latest update: ') +
	chalk.whiteBright(latestUpdate.toLocaleDateString())
)

console.log(chalk.gray('═'.repeat(54) + '\n'))

console.log(rainbow('        🚀 Enjoy the features & stay connected! 🚀        \n'))

const makeWASocket = config => {
	const newConfig = {
		...DEFAULT_CONNECTION_CONFIG,
		...config,

		logger: config?.logger ?? DEFAULT_CONNECTION_CONFIG.logger
	}
	applyPerformanceMode(newConfig)
	return makeMessageBuilderSocket(newConfig)
}

makeWASocket.default = makeWASocket

export * from '../WAProto/index.js'
export * from './constants.js'
export * from './defaults.js'
export * from './binary/wa-binary.js'
export * from './wam/wam.js'
export * from './wam/wam-constants.js'
export * from './socket/usync.js'
export * from './socket/socket-builder.js'
export { CHAT_THEMES } from './socket/messages-send.js'
export * from './foundation/ai-rich.js'
export * from './foundation/builders.js'
export * from './foundation/qrcode-terminal.js'
export * from './foundation/performance.js'
export * from './utils/wa-protocol-core.js'
export * from './utils/auth-state-core.js'
export * from './utils/auth-state-storage.js'
export * from './utils/use-keyv-auth-state.js'
export * from './utils/modern-messages.js'
export * from './utils/check-status.js'
export * from './utils/cstoken.js'
export * from './utils/spam-report-utils.js'
export * from './utils/media.js'
export * from './utils/message-compose.js'
export * from './utils/chat-sync.js'
export * from './utils/message-processing.js'

export { makeWASocket }
export default makeWASocket
