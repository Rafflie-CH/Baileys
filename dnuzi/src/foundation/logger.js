const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60 }

/**
 * Returns true when the logger would actually emit at the given numeric level value.
 * Use this before constructing expensive log arguments.
 * @param {object} state - internal logger state reference
 * @param {number} targetLevel - numeric level value from LEVELS
 * @returns {boolean}
 */
function _isEnabled(state, targetLevel) {
	return targetLevel >= (LEVELS[state.level] ?? LEVELS.info)
}

function serializeError(err) {
	if (!(err instanceof Error)) return err
	return { type: err.name, message: err.message, stack: err.stack, ...err }
}

function createLogger(bindings = {}, level = 'info') {
	const state = { level }

	function write(levelName, args) {
		if (LEVELS[levelName] < LEVELS[state.level]) return

		let obj = {}
		let msg = ''
		if (args.length && typeof args[0] === 'object' && args[0] !== null) {
			obj = args[0]
			msg = args[1] ?? ''
		} else {
			msg = args[0] ?? ''
		}
		if (obj.err) obj = { ...obj, err: serializeError(obj.err) }

		const line = {
			level: LEVELS[levelName],
			time: Date.now(),
			...bindings,
			...obj,
			msg
		}

		const out = levelName === 'error' || levelName === 'fatal' ? process.stderr : process.stdout
		out.write(JSON.stringify(line) + '\n')
	}

	const logger = {
		get level() {
			return state.level
		},
		set level(v) {
			state.level = v
		},
		/**
		 * Returns true when the logger would emit at the given level.
		 * Use this guard before constructing expensive log objects.
		 * @param {'trace'|'debug'|'info'|'warn'|'error'|'fatal'} levelName
		 * @returns {boolean}
		 */
		isLevelEnabled(levelName) {
			return _isEnabled(state, LEVELS[levelName] ?? LEVELS.info)
		},
		trace: (...a) => { if (_isEnabled(state, 10)) write('trace', a) },
		debug: (...a) => { if (_isEnabled(state, 20)) write('debug', a) },
		info: (...a) => { if (_isEnabled(state, 30)) write('info', a) },
		warn: (...a) => { if (_isEnabled(state, 40)) write('warn', a) },
		error: (...a) => { if (_isEnabled(state, 50)) write('error', a) },
		fatal: (...a) => { if (_isEnabled(state, 60)) write('fatal', a) },
		child(childBindings = {}) {
			return createLogger({ ...bindings, ...childBindings }, state.level)
		}
	}

	return logger
}

export default createLogger()
export { createLogger }
