import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { proto } from '../../WAProto/index.js'
import { initAuthCreds } from './auth-state-core.js'
import { BufferJSON } from './wa-protocol-core.js'
import { Cache } from '../foundation/cache.js'
import { makeKeyedMutex } from '../foundation/concurrency.js'
import { SqlDatabase } from '../foundation/sql-database.js'

export const useMultiFileAuthState = async folder => {
	const fileLock = makeKeyedMutex()

	const fixFileName = file => file?.replace(/\//g, '__')?.replace(/:/g, '-')

	const writeData = async (data, file) => {
		const filePath = join(folder, fixFileName(file))
		return fileLock.mutex(filePath, () => writeFile(filePath, JSON.stringify(data, BufferJSON.replacer)))
	}
	const readData = async file => {
		try {
			const filePath = join(folder, fixFileName(file))
			return await fileLock.mutex(filePath, async () => {
				const data = await readFile(filePath, { encoding: 'utf-8' })
				return JSON.parse(data, BufferJSON.reviver)
			})
		} catch {
			return null
		}
	}
	const removeData = async file => {
		try {
			const filePath = join(folder, fixFileName(file))
			await fileLock.mutex(filePath, async () => {
				try {
					await unlink(filePath)
				} catch {

				}
			})
		} catch {

		}
	}

	const folderInfo = await stat(folder).catch(() => {})
	if (folderInfo) {
		if (!folderInfo.isDirectory()) {
			throw new Error(`found something that is not a directory at ${folder}, either delete it or specify a different location`)
		}
	} else {
		await mkdir(folder, { recursive: true })
	}

	const creds = (await readData('creds.json')) || initAuthCreds()

	return {
		state: {
			creds,
			keys: {
				get: async (type, ids) => {
					const data = {}
					await Promise.all(
						ids.map(async id => {
							let value = await readData(`${type}-${id}.json`)
							if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value)
							data[id] = value
						})
					)
					return data
				},
				set: async data => {
					const tasks = []
					for (const category in data) {
						for (const id in data[category]) {
							const value = data[category][id]
							const file = `${category}-${id}.json`
							tasks.push(value ? writeData(value, file) : removeData(file))
						}
					}
					await Promise.all(tasks)
				}
			}
		},
		saveCreds: async () => writeData(creds, 'creds.json')
	}
}

const SIGNAL_STORE_TTL_MS = 5 * 60 * 1000
const FLUSH_TIMEOUT_MS = 3000

export const useSingleFileAuthState = async fileName => {
	const cache = new Cache({ max: 10000, ttl: SIGNAL_STORE_TTL_MS })
	const mutex = makeKeyedMutex()
	let fileData = {}
	let isLoaded = false
	let flushTimeout = null

	const loadKey = () =>
		mutex.mutex('__file__', async () => {
			if (isLoaded) return
			try {
				const data = JSON.parse(await readFile(fileName, 'utf-8'), BufferJSON.reviver)
				fileData = data || {}
				for (const [keyName, value] of Object.entries(fileData)) cache.set(keyName, value)
			} catch {
				fileData = {}
			}
			isLoaded = true
		})

	const flushKey = () => {
		if (flushTimeout) return
		flushTimeout = setTimeout(async () => {
			flushTimeout = null
			await mutex.mutex('__file__', async () => {
				try {
					const tempFile = fileName + '.temp'
					await writeFile(tempFile, JSON.stringify(fileData, BufferJSON.replacer))
					await rename(tempFile, fileName)
				} catch {

				}
			})
		}, FLUSH_TIMEOUT_MS)
	}

	const writeKey = (keyName, value) => {
		cache.set(keyName, value)
		fileData[keyName] = value
		flushKey()
	}
	const removeKey = keyName => {
		cache.delete(keyName)
		delete fileData[keyName]
		flushKey()
	}

	const fileInfo = await stat(fileName).catch(() => null)
	if (!fileInfo) {
		await writeFile(fileName, '{}')
	} else if (!fileInfo.isFile()) {
		throw new Error(`found something that is not a file at ${fileName}, either delete it or specify a different location`)
	}

	await loadKey()
	const creds = fileData['creds'] || initAuthCreds()

	return {
		state: {
			creds,
			keys: {
				get: (type, ids) => {
					const data = {}
					for (const id of ids) {
						const keyName = type + id
						let value = cache.get(keyName)
						if (value === undefined && fileData[keyName] !== undefined) {
							value = fileData[keyName]
							cache.set(keyName, value)
						}
						if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value)
						data[id] = value
					}
					return data
				},
				set: data => {
					for (const category in data) {
						for (const id in data[category]) {
							const keyName = category + id
							const value = data[category][id]
							value ? writeKey(keyName, value) : removeKey(keyName)
						}
					}
				}
			}
		},
		saveCreds: () => writeKey('creds', creds)
	}
}

function adaptDb(db) {
	const pragma = typeof db.pragma === 'function' ? stmt => db.pragma(stmt) : stmt => db.exec(`PRAGMA ${stmt}`)
	const transaction =
		typeof db.transaction === 'function'
			? fn => db.transaction(fn)
			: fn =>
					(...args) => {
						db.exec('BEGIN')
						try {
							const result = fn(...args)
							db.exec('COMMIT')
							return result
						} catch (err) {
							db.exec('ROLLBACK')
							throw err
						}
					}
	return { db, pragma, transaction }
}

const CREDS_ROW_KEY = '__creds__'
const CREATE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS creds (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS signal_keys (
  type TEXT NOT NULL,
  id TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (type, id)
);
CREATE INDEX IF NOT EXISTS signal_keys_type_idx ON signal_keys(type);
`

export async function useSqliteAuthState(opts) {
	const rawDb = opts.database ?? new SqlDatabase(opts.dbPath)
	const { db, pragma, transaction } = adaptDb(rawDb)

	pragma('journal_mode = WAL')
	pragma('synchronous = NORMAL')
	db.exec(CREATE_SCHEMA_SQL)

	const stmts = {
		credsSelect: db.prepare('SELECT value FROM creds WHERE key = ?'),
		credsUpsert: db.prepare('INSERT INTO creds (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
		keySelect: db.prepare('SELECT value FROM signal_keys WHERE type = ? AND id = ?'),
		keyUpsert: db.prepare('INSERT INTO signal_keys (type, id, value) VALUES (?, ?, ?) ON CONFLICT(type, id) DO UPDATE SET value = excluded.value'),
		keyDelete: db.prepare('DELETE FROM signal_keys WHERE type = ? AND id = ?'),
		keyListIds: db.prepare('SELECT id FROM signal_keys WHERE type = ?'),
		keyList: db.prepare('SELECT id, value FROM signal_keys WHERE type = ?'),
		clearKeys: db.prepare('DELETE FROM signal_keys')
	}

	const loadCreds = () => {
		const row = stmts.credsSelect.get(CREDS_ROW_KEY)
		if (!row) return initAuthCreds()
		return JSON.parse(row.value, BufferJSON.reviver)
	}
	const persistCreds = creds => {
		stmts.credsUpsert.run(CREDS_ROW_KEY, JSON.stringify(creds, BufferJSON.replacer))
	}

	const creds = loadCreds()

	return {
		state: {
			creds,
			keys: {
				get: async (type, ids) => {
					const data = {}
					for (const id of ids) {
						const row = stmts.keySelect.get(type, id)
						if (row) {
							let value = JSON.parse(row.value, BufferJSON.reviver)
							if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value)
							data[id] = value
						}
					}
					return data
				},
				set: async data => {
					const writeTx = transaction(() => {
						for (const category in data) {
							for (const id in data[category]) {
								const value = data[category][id]
								if (value) {
									stmts.keyUpsert.run(category, id, JSON.stringify(value, BufferJSON.replacer))
								} else {
									stmts.keyDelete.run(category, id)
								}
							}
						}
					})
					writeTx()
				}
			}
		},
		saveCreds: async () => persistCreds(creds)
	}
}

async function resolveMongoCollection(opts, secondArg) {
	let collection = null
	let client = null
	let sessionId = null

	if (typeof opts === 'string') {
		if (opts.startsWith('mongodb://') || opts.startsWith('mongodb+srv://')) {
			opts = { url: opts }
			if (typeof secondArg === 'string') {
				sessionId = secondArg
			} else if (secondArg && typeof secondArg === 'object') {
				opts = { ...opts, ...secondArg }
				sessionId = opts.sessionId
			}
		} else {
			throw new Error(`Invalid MongoDB connection string: "${opts}"`)
		}
	} else if (typeof secondArg === 'string') {
		sessionId = secondArg
	}

	if (!opts) {
		throw new Error('useMongoDBAuthState requires a MongoDB collection, database, client, or connection options')
	}

	if (opts.sessionId && !sessionId) {
		sessionId = opts.sessionId
	}

	// 1. Direct MongoDB Collection or Mongoose Model
	if (typeof opts.findOne === 'function' && (typeof opts.updateOne === 'function' || typeof opts.findOneAndUpdate === 'function')) {
		collection = opts
	} else if (opts.collection) {
		if (typeof opts.collection === 'object' && typeof opts.collection.findOne === 'function') {
			collection = opts.collection
		} else if (typeof opts.collection === 'function' && typeof opts.databaseName === 'string') {
			const colName = opts.collectionName || 'auth_state'
			collection = opts.collection(colName)
		}
	}

	// 2. Mongoose model unwrapping
	if (!collection && opts.schema && opts.collection && typeof opts.collection.findOne === 'function') {
		collection = opts.collection
	}

	// 3. opts.db or opts.database as a Db instance
	if (!collection && opts.db && typeof opts.db.collection === 'function') {
		const colName = opts.collectionName || 'auth_state'
		collection = opts.db.collection(colName)
	}
	if (!collection && opts.database && typeof opts.database.collection === 'function') {
		const colName = opts.collectionName || 'auth_state'
		collection = opts.database.collection(colName)
	}

	// 4. opts.client or direct MongoClient instance
	if (!collection && typeof opts.db === 'function' && typeof opts.connect === 'function') {
		client = opts
		const dbName = opts.dbName || opts.databaseName || undefined
		const db = client.db(dbName)
		const colName = opts.collectionName || 'auth_state'
		collection = db.collection(colName)
	} else if (!collection && opts.client && typeof opts.client.db === 'function') {
		client = opts.client
		const dbName = opts.dbName || opts.databaseName || (typeof opts.database === 'string' ? opts.database : undefined)
		const db = client.db(dbName)
		const colName = opts.collectionName || 'auth_state'
		collection = db.collection(colName)
	}

	// 5. Connection URL / URI
	if (!collection && (opts.url || opts.uri)) {
		const connectionUrl = opts.url || opts.uri
		let mongodb
		try {
			mongodb = await import('mongodb')
		} catch {
			throw new Error(
				'The "mongodb" package is required to connect to MongoDB via URL. Please install it using: npm install mongodb'
			)
		}
		const MongoClient = mongodb.MongoClient || mongodb.default?.MongoClient || mongodb.default
		client = new MongoClient(connectionUrl, opts.mongoOptions)
		await client.connect()
		const dbName = opts.dbName || opts.databaseName || (typeof opts.database === 'string' ? opts.database : undefined)
		const db = client.db(dbName)
		const colName = opts.collectionName || 'auth_state'
		collection = db.collection(colName)
	}

	if (!collection) {
		throw new Error(
			'Could not resolve MongoDB collection. Please provide a collection, db, client, or { url } in options.'
		)
	}

	return { collection, client, sessionId }
}

export async function useMongoDBAuthState(opts, secondArg) {
	const { collection, client, sessionId } = await resolveMongoCollection(opts, secondArg)

	if (typeof collection.createIndex === 'function') {
		collection.createIndex({ sessionId: 1, type: 1 }, { background: true }).catch(() => {})
	}

	const makeDocId = (type, id) => {
		const key = id ? `${type}-${id}` : type
		return sessionId ? `${sessionId}:${key}` : key
	}

	const getAltDocId = (type, id) => {
		if (!sessionId) return null
		const key = id ? `${type}-${id}` : type
		return `${sessionId}_${key}`
	}

	const parseDocValue = (doc, type) => {
		if (!doc) return undefined
		const raw = doc.value !== undefined ? doc.value : doc.data
		if (raw === undefined || raw === null) return undefined
		let value
		if (typeof raw === 'string') {
			value = JSON.parse(raw, BufferJSON.reviver)
		} else if (typeof raw === 'object') {
			value = JSON.parse(JSON.stringify(raw), BufferJSON.reviver)
		} else {
			value = raw
		}
		if (type === 'app-state-sync-key' && value) {
			value = proto.Message.AppStateSyncKeyData.fromObject(value)
		}
		return value
	}

	const credsDocId = makeDocId('creds')

	const loadCreds = async () => {
		let doc = await collection.findOne({ _id: credsDocId })
		if (!doc && sessionId) {
			const altId = getAltDocId('creds')
			if (altId) doc = await collection.findOne({ _id: altId })
		}
		if (!doc && !sessionId) {
			doc = await collection.findOne({ _id: '__creds__' })
		}
		if (!doc) return initAuthCreds()
		const value = parseDocValue(doc, 'creds')
		return value || initAuthCreds()
	}

	const persistCreds = async currentCreds => {
		const serialized = JSON.stringify(currentCreds, BufferJSON.replacer)
		await collection.updateOne(
			{ _id: credsDocId },
			{
				$set: {
					_id: credsDocId,
					type: 'creds',
					keyId: 'creds',
					sessionId: sessionId || null,
					value: serialized
				}
			},
			{ upsert: true }
		)
	}

	const creds = (await loadCreds()) || initAuthCreds()

	return {
		state: {
			creds,
			keys: {
				get: async (type, ids) => {
					const data = {}
					if (!ids || ids.length === 0) return data

					const idMap = new Map()
					const queryIds = []
					for (const id of ids) {
						const docId = makeDocId(type, id)
						queryIds.push(docId)
						idMap.set(docId, id)
						const altId = getAltDocId(type, id)
						if (altId) {
							queryIds.push(altId)
							idMap.set(altId, id)
						}
					}

					let docs = []
					try {
						const cursor = collection.find({ _id: { $in: queryIds } })
						docs = typeof cursor?.toArray === 'function' ? await cursor.toArray() : await cursor
					} catch {
						docs = await Promise.all(
							queryIds.map(async qId => {
								try {
									return await collection.findOne({ _id: qId })
								} catch {
									return null
								}
							})
						)
					}

					if (Array.isArray(docs)) {
						for (const doc of docs) {
							if (!doc) continue
							const id = idMap.get(doc._id) ?? doc.keyId ?? doc.id
							if (id !== undefined) {
								const value = parseDocValue(doc, type)
								if (value !== undefined) {
									data[id] = value
								}
							}
						}
					}

					return data
				},
				set: async data => {
					const writes = []
					const deletes = []
					const bulkOps = []

					for (const category in data) {
						for (const id in data[category]) {
							const value = data[category][id]
							const docId = makeDocId(category, id)
							if (value) {
								const serialized = JSON.stringify(value, BufferJSON.replacer)
								const updateDoc = {
									_id: docId,
									type: category,
									keyId: id,
									sessionId: sessionId || null,
									value: serialized
								}
								bulkOps.push({
									updateOne: {
										filter: { _id: docId },
										update: { $set: updateDoc },
										upsert: true
									}
								})
								writes.push({ filter: { _id: docId }, update: { $set: updateDoc } })
							} else {
								bulkOps.push({
									deleteOne: {
										filter: { _id: docId }
									}
								})
								deletes.push({ filter: { _id: docId } })
							}
						}
					}

					if (bulkOps.length === 0) return

					let bulkSucceeded = false
					if (typeof collection.bulkWrite === 'function') {
						try {
							await collection.bulkWrite(bulkOps, { ordered: false })
							bulkSucceeded = true
						} catch {
							bulkSucceeded = false
						}
					}

					if (!bulkSucceeded) {
						await Promise.all([
							...writes.map(w => collection.updateOne(w.filter, w.update, { upsert: true })),
							...deletes.map(d => collection.deleteOne(d.filter))
						])
					}
				}
			}
		},
		saveCreds: async newCreds => {
			if (newCreds) Object.assign(creds, newCreds)
			await persistCreds(creds)
		},
		collection,
		client,
		clearState: async () => {
			if (sessionId) {
				const filter = {
					$or: [
						{ sessionId },
						{ _id: { $regex: `^${sessionId}[:_]` } }
					]
				}
				if (typeof collection.deleteMany === 'function') {
					await collection.deleteMany(filter)
				}
			} else {
				if (typeof collection.deleteMany === 'function') {
					await collection.deleteMany({})
				}
			}
		}
	}
}

export const useMongoAuthState = useMongoDBAuthState
export const useMongoDbAuthState = useMongoDBAuthState


export { useKeyvAuthState, hasKeyvAuth, clearAdapterCache } from './use-keyv-auth-state.js'
