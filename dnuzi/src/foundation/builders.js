/**
 * src/foundation/builders.js
 * Fluent message builders for @dnuzi/baileys
 * — CJS-compatible, zero top-level await
 */

import crypto from 'crypto'
import { proto } from '../../WAProto/index.js'
import { generateWAMessage, generateWAMessageFromContent, prepareStickerPackMessage, prepareWAMessageMedia } from '../utils/message-compose.js'
import { generateMessageIDV2 } from '../utils/wa-protocol-core.js'
import { extractImageThumb } from '../utils/media.js'
import { getBizBinaryNode } from '../binary/wa-binary.js'

// BOT_RENDERING_CONFIG_METADATA (from upstream lib/Defaults/index.js)
export const BOT_RENDERING_CONFIG_METADATA = {
    bloksVersioningId: '6e955f4ffe31e9c45cd7702090f9b02107f6ef04bbbae6062a2d9c9b99e03f05',
    pixelDensity: 2.75
}

const delay = ms => new Promise(r => setTimeout(r, ms))

// ─── resolveNativeFlowButtons (from upstream lib/Utils/native-flow.js) ─────────
export const resolveNativeFlowButtons = (rawButtons) => {
    const buttons = Array.isArray(rawButtons) ? rawButtons : [rawButtons]
    return buttons.filter(Boolean).map(b => {
        if (b.name && b.buttonParamsJson !== undefined) return b  // already formatted
        const text = b.text ?? b.display_text ?? ''
        if (b.sections) return { name: 'single_select', buttonParamsJson: JSON.stringify({ title: text, sections: b.sections }) }
        if (b.url && b.useWebview) return { name: 'cta_open_webview', buttonParamsJson: JSON.stringify({ display_text: text, url: b.url }) }
        if (b.url) return { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: text, url: b.url, merchant_url: b.merchantUrl ?? b.url }) }
        if (b.call) return { name: 'cta_call', buttonParamsJson: JSON.stringify({ display_text: text, phone_number: b.call }) }
        if (b.copy) return { name: 'cta_copy', buttonParamsJson: JSON.stringify({ display_text: text, copy_code: b.copy }) }
        if (b.flow_id ?? b.flowId) return { name: 'flow', buttonParamsJson: JSON.stringify({ display_text: text, flow_id: b.flow_id ?? b.flowId, flow_token: b.flow_token ?? b.flowToken ?? crypto.randomUUID() }) }
        if (b.remind) return { name: 'cta_reminder', buttonParamsJson: JSON.stringify({ display_text: text, ...b.remind }) }
        if (b.cancelReminder) return { name: 'cta_cancel_reminder', buttonParamsJson: JSON.stringify({ display_text: text }) }
        if (b.location) return { name: 'send_location', buttonParamsJson: JSON.stringify({ display_text: text }) }
        if (b.address) return { name: 'address_message', buttonParamsJson: JSON.stringify({ display_text: text }) }
        if (b.catalog) return { name: 'catalog_message', buttonParamsJson: JSON.stringify({ display_text: text, ...b.catalog }) }
        if (b.reviewAndPay) return { name: 'review_and_pay', buttonParamsJson: JSON.stringify({ display_text: text, ...b.reviewAndPay }) }
        if (b.reviewOrder) return { name: 'review_order', buttonParamsJson: JSON.stringify({ display_text: text, ...b.reviewOrder }) }
        if (b.orderDetails) return { name: 'order_details', buttonParamsJson: JSON.stringify({ display_text: text, ...b.orderDetails }) }
        if (b.paymentStatus) return { name: 'payment_status', buttonParamsJson: JSON.stringify({ display_text: text, ...b.paymentStatus }) }
        if (b.transactionDetails) return { name: 'transaction_details', buttonParamsJson: JSON.stringify({ display_text: text, ...b.transactionDetails }) }
        // default: quick_reply
        return { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: text, id: b.id ?? text }) }
    })
}

export const makeWhatsAppFlowButton = flow => ({
    name: flow?.nativeFlowName || 'galaxy_message',
    buttonParamsJson: JSON.stringify({
        name: flow?.nativeFlowName || 'galaxy_message',
        flow_message_version: String(flow?.flowMessageVersion ?? '3'),
        flow_token: String(flow?.flowToken ?? crypto.randomUUID()),
        flow_id: String(flow?.flowId ?? ''),
        flow_cta: String(flow?.cta ?? 'Open'),
        flow_action: flow?.action ?? 'navigate',
        ...(flow?.actionPayload ? { flow_action_payload: flow.actionPayload } : {}),
        ...(flow?.metadata ? { flow_metadata: flow.metadata } : {})
    })
})

// ─── norm & helpers ───────────────────────────────────────────────────────────
export const getRandomHex = () => '#' + Array.from(crypto.getRandomValues(new Uint8Array(3)), b => b.toString(16).padStart(2, '0')).join('')

export const norm = (data, opts = {}) => {
    if (!data) return { ...opts }
    if (Array.isArray(data)) return { stickers: data, ...opts }
    if (typeof data !== 'object') return { ...opts }
    const keys = Object.keys(data)
    const base = keys.length && keys.every(k => !isNaN(k)) ? { stickers: Object.values(data) } : { ...data }
    return { ...base, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v != null)) }
}

export const q = quoted => quoted ? { quoted } : {}

// ─── BaseBuilder ──────────────────────────────────────────────────────────────
export class BaseBuilder {
    #client; #data = {}
    constructor(client) {
        if (!client) throw new Error('Socket client is required')
        this.#client = client
    }
    from(data, opts = {}) { this.#data = norm(data, opts); return this }
    get data() { return this.#data }
    get client() { return this.#client }
}

// ─── buildDispatch & buildPlugins ─────────────────────────────────────────────
export const buildDispatch = (builders, handlers = {}) => ({
    ...Object.fromEntries(builders.flatMap(B => (B.dispatchKeys ?? []).map(key => [key, (sock, jid, content, opts) => {
        const { relay, upload, waUploadToServer, logger, ...safeOpts } = opts ?? {}
        const b = new B(sock)
        return (typeof b.from === 'function' ? b.from(content[key], safeOpts) : b).send(jid, opts)
    }]))),
    ...handlers
})

const toFactoryName = key => key.replace(/(?:Message|Pack|Packet)$/i, '').toLowerCase()
const toSendName = key => key.toLowerCase().startsWith('send') ? key : 'send' + key.charAt(0).toUpperCase() + key.slice(1)

export const buildPlugins = (builders, extra = {}) => {
    const seen = new Set()
    const entries = []
    for (const B of builders) {
        for (const [name, factory] of Object.entries(B.shortcuts ?? {})) {
            if (!seen.has(name)) { seen.add(name); entries.push([name, factory]) }
        }
        for (const key of B.dispatchKeys ?? []) {
            const factoryName = toFactoryName(key)
            const sendName = toSendName(key)
            if (!seen.has(factoryName)) { seen.add(factoryName); entries.push([factoryName, sock => opts => new B(sock, opts)]) }
            if (!seen.has(sendName)) { seen.add(sendName); entries.push([sendName, sock => (jid, data, opts = {}) => new B(sock).from(data, opts).send(jid, opts)]) }
        }
        const className = B.name?.toLowerCase()
        if (className && !seen.has(className)) { seen.add(className); entries.push([className, sock => opts => new B(sock, opts)]) }
    }
    for (const [name, factory] of Object.entries(extra)) {
        const idx = entries.findIndex(([n]) => n === name)
        if (idx === -1) { seen.add(name); entries.push([name, factory]) }
        else entries[idx] = [name, factory]
    }
    return Object.fromEntries(entries)
}

// ─── Handlers ─────────────────────────────────────────────────────────────────
export async function handleGroupStatus(sock, jid, content, config) {
    const needsBackground = !content.image && !content.video
    const msg = await generateWAMessage(jid, content, {
        logger: sock.logger, userJid: sock.user?.id, upload: sock.waUploadToServer,
        getUrlInfo: text => Promise.resolve(null),
        ...(needsBackground && {
            font: content.font ?? Math.floor(Math.random() * 9),
            textColor: content.textColor || getRandomHex(),
            backgroundColor: content.backgroundColor || getRandomHex()
        })
    })
    return sock.relayMessage(jid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [{ tag: 'meta', attrs: { is_group_status: 'true' }, content: undefined }]
    })
}

export async function handleStatusMention(sock, jid, d, config) {
    const userJid = sock.user?.id
    const mediaType = d.image ? 'image' : 'video'
    const media = await prepareWAMessageMedia({ [mediaType]: d.image ?? d.video }, { upload: sock.waUploadToServer })
    const statusMsg = await sock.relayMessage('status@broadcast', { ...media }, {
        statusJidList: [d.mentions, userJid].filter(Boolean),
        additionalNodes: [{ tag: 'meta', attrs: {}, content: [{ tag: 'mentioned_users', attrs: {}, content: [{ tag: 'to', attrs: { jid: d.mentions }, content: undefined }] }] }]
    })
    const mentionMsg = await generateWAMessageFromContent(jid, {
        statusMentionMessage: proto.Message.StatusMentionMessage.create({
            message: { protocolMessage: proto.Message.ProtocolMessage.create({ messageId: statusMsg?.key?.id ?? d.mentions, type: proto.Message.ProtocolMessage.Type.STATUS_MENTION_MESSAGE }) }
        })
    }, { userJid })
    return sock.relayMessage(jid, mentionMsg.message, {
        messageId: mentionMsg.key.id,
        additionalNodes: [{ tag: 'meta', attrs: { is_status_mention: 'true' }, content: undefined }]
    })
}

export async function handlePollResult(sock, jid, p) {
    const msg = await generateWAMessageFromContent(jid, {
        pollResultSnapshotMessage: proto.Message.PollResultSnapshotMessage.create({
            name: p.name,
            pollVotes: (p.pollVotes ?? []).map(v => proto.Message.PollResultSnapshotMessage.PollVote.create({
                optionName: v.optionName,
                optionVoteCount: String(v.optionVoteCount ?? 0)
            })),
            contextInfo: proto.ContextInfo.create({ isForwarded: true, forwardingScore: 1 })
        })
    }, { userJid: sock.user?.id })
    await sock.relayMessage(jid, msg.message, { messageId: msg.key.id })
    return msg
}

export async function handleNativeFlow(sock, jid, content, opts = {}) {
    const rawButtons = content.nativeFlow
    const resolved = resolveNativeFlowButtons(rawButtons)
    const offerParams = content.offerText
        ? { limited_time_offer: { text: content.offerText, url: content.offerUrl || '', copy_code: content.offerCode || '', expiration_time: content.offerExpiration ? Math.floor(content.offerExpiration / 1000) : 0 } }
        : {}
    const messageParams = { ...offerParams }
    if (content.optionText) messageParams.bottom_sheet = { in_thread_buttons_limit: 1, divider_indices: Array.from({ length: resolved.length }, (_, i) => i), list_title: content.optionTitle || content.optionText, button_title: content.optionText }
    if (content.interactiveAsTemplate) {
        return sock.sendMessage(jid, {
            ...content, nativeFlow: undefined, interactiveButtons: undefined,
            templateButtons: resolved.map(b => {
                const p = JSON.parse(b.buttonParamsJson ?? '{}')
                return b.name === 'cta_url' ? { text: p.display_text, url: p.url }
                    : b.name === 'cta_call' ? { text: p.display_text, call: p.phone_number }
                    : { text: p.display_text, id: p.id }
            })
        }, opts)
    }
    return sock.sendMessage(jid, {
        ...content, nativeFlow: undefined,
        interactiveButtons: resolved,
        ...(Object.keys(messageParams).length ? { messageParamsJson: JSON.stringify(messageParams) } : {})
    }, opts)
}

// ─── Primitive & handler shortcuts ────────────────────────────────────────────
export const PRIMITIVE_SHORTCUTS = {
    sendText: sock => (jid, text, opts = {}) => sock.sendMessage(jid, { text }, opts),
    sendImage: sock => (jid, image, caption = '', opts = {}) => sock.sendMessage(jid, { image, caption }, opts),
    sendVideo: sock => (jid, video, caption = '', opts = {}) => sock.sendMessage(jid, { video, caption }, opts),
    sendDocument: sock => (jid, document, caption = '', opts = {}) => sock.sendMessage(jid, { document, caption }, opts),
    sendAudio: sock => (jid, audio, opts = {}) => sock.sendMessage(jid, { audio, ptt: opts.ptt ?? false, ...opts }),
    sendSticker: sock => (jid, sticker, opts = {}) => sock.sendMessage(jid, { sticker }, opts),
    sendLocation: sock => (jid, location, opts = {}) => sock.sendMessage(jid, { location }, opts),
    sendContact: sock => (jid, contact, opts = {}) => sock.sendMessage(jid, { contacts: { displayName: contact.name ?? '', contacts: [contact] } }, opts),
    sendReaction: sock => (jid, key, emoji, opts = {}) => sock.sendMessage(jid, { react: { text: emoji, key } }, opts),
    sendForward: sock => (jid, message, opts = {}) => sock.sendMessage(jid, { forward: message, force: opts.force }, opts)
}

export const HANDLER_SHORTCUTS = {
    sendStatusMentionMessage: (sock, config) => (jid, data) => handleStatusMention(sock, jid, norm(data), config),
    sendStatusMentions: (sock, config) => (jid, data) => handleStatusMention(sock, jid, norm(data), config),
    sendPollResultMessage: sock => (jid, data) => handlePollResult(sock, jid, norm(data)),
    sendGroupStatusMessage: (sock, config) => (jid, content, opts = {}) => handleGroupStatus(sock, jid, norm(content), config),
    sendNativeFlow: sock => (jid, content, opts = {}) => handleNativeFlow(sock, jid, norm(content), opts)
}

// ─── Button ───────────────────────────────────────────────────────────────────
export class Button {
    #client; #buttons = []; #header = {}; #body = ''; #footer = ''
    #title = ''; #subtitle = ''; #params = {}; #mode = 'native'

    constructor(client, opts = {}) {
        if (!client) throw new Error('Socket client is required')
        this.#client = client
        if (opts.mode) this.#mode = opts.mode
    }

    setTitle(t) { this.#title = t; return this }
    setSubtitle(s) { this.#subtitle = s; return this }
    setBody(t) { this.#body = t; return this }
    setFooter(t) { this.#footer = t; return this }
    #resolveLocation(lat, lon, name, opts = {}) {
        const o = (typeof lat === 'object' && lat !== null) ? lat : (typeof lat === 'string' && lon === undefined) ? { title: lat, ...opts } : { lat, lon, name, ...opts }
        return { locationMessage: { degreesLatitude: o.lat ?? o.latitude ?? 0, degreesLongitude: o.lon ?? o.longitude ?? 0, ...(o.name ?? o.title ? { name: o.name ?? o.title } : {}), ...(o.address != null ? { address: o.address } : {}) } }
    }
    setLocation(lat, lon, name, opts = {}) { if (typeof lon === 'object' && lon !== null) { opts = lon; lon = undefined } this.#header = this.#resolveLocation(lat, lon, name, opts); return this }
    setLocationHeader(lat, lon, name, opts = {}) { if (typeof lon === 'object' && lon !== null) { opts = lon; lon = undefined } this.#header = { _headerType: proto.Message.ButtonsMessage?.HeaderType?.LOCATION, ...this.#resolveLocation(lat, lon, name, opts) }; return this }
    setImage(url, opts = {}) { this.#header = { _headerType: proto.Message.ButtonsMessage?.HeaderType?.IMAGE, imageMessage: { url, ...opts } }; return this }
    setVideo(url, opts = {}) { this.#header = { _headerType: proto.Message.ButtonsMessage?.HeaderType?.VIDEO, videoMessage: { url, ...opts } }; return this }
    setDocument(url, fileName = 'file', opts = {}) { this.#header = { _headerType: proto.Message.ButtonsMessage?.HeaderType?.DOCUMENT, documentMessage: { url, fileName, ...opts } }; return this }
    setText(text) { this.#header = { _headerType: proto.Message.ButtonsMessage?.HeaderType?.TEXT, text }; return this }
    setParams(p) { this.#params = p; return this }
    setLimitedTimeOffer(exp) { this.#params.limited_time_offer = { expiration_time_ms: exp }; return this }
    setBottomSheet(opts = {}) { this.#params.bottom_sheet = opts; return this }
    #addNative(name, params) { this.#mode = 'native'; this.#buttons.push({ name, buttonParamsJson: JSON.stringify(params) }); return this }
    reply(text, id) { return this.#addNative('quick_reply', { display_text: text, id }) }
    url(text, url, merchantUrl) { return this.#addNative('cta_url', { display_text: text, url, merchant_url: merchantUrl ?? url }) }
    call(text, phone) { return this.#addNative('cta_call', { display_text: text, phone_number: phone }) }
    copy(text, code) { return this.#addNative('cta_copy', { display_text: text, copy_code: code }) }
    openWebview(text, url, opts = {}) { return this.#addNative('cta_open_webview', { display_text: text, url, ...opts }) }
    catalog(text, opts = {}) { return this.#addNative('catalog', { display_text: text, ...opts }) }
    flow(text, flowId, opts = {}) { return this.#addNative('flow', { display_text: text, flow_id: flowId, flow_token: opts.token ?? crypto.randomUUID(), ...opts }) }
    remind(text, opts = {}) { return this.#addNative('cta_reminder', { display_text: text, ...opts }) }
    cancelReminder(text, opts = {}) { return this.#addNative('cta_cancel_reminder', { display_text: text, ...opts }) }
    address(text, opts = {}) { return this.#addNative('address', { display_text: text, ...opts }) }
    sendLocation(text) { return this.#addNative('send_location', { display_text: text }) }
    reviewAndPay(text, opts = {}) { return this.#addNative('review_and_pay', { display_text: text, ...opts }) }
    reviewOrder(text, opts = {}) { return this.#addNative('review_order', { display_text: text, ...opts }) }
    orderDetails(text, opts = {}) { return this.#addNative('order_details', { display_text: text, ...opts }) }
    paymentStatus(text, opts = {}) { return this.#addNative('payment_status', { display_text: text, ...opts }) }
    transactionDetails(text, opts = {}) { return this.#addNative('transaction_details', { display_text: text, ...opts }) }
    select(title, sections) { return this.#addNative('single_select', { title, sections }) }

    legacyButton(text, id) { this.#mode = 'legacy'; this.#buttons.push({ buttonId: id, buttonText: { displayText: text }, type: 1 }); return this }
    templateReply(text, id) { this.#mode = 'template'; this.#buttons.push({ quickReplyButton: { displayText: text, id } }); return this }
    templateUrl(text, url) { this.#mode = 'template'; this.#buttons.push({ urlButton: { displayText: text, url } }); return this }
    templateCall(text, phone) { this.#mode = 'template'; this.#buttons.push({ callButton: { displayText: text, phoneNumber: phone } }); return this }

    toCard() { return { header: this.#header, body: { text: this.#body }, footer: { text: this.#footer }, nativeFlowMessage: { buttons: this.#buttons } } }

    async build(jid, opts = {}) {
        const messageId = opts.messageId ?? generateMessageIDV2()
        const userJid = this.#client.user?.id
        if (this.#mode === 'legacy') {
            const { _headerType, ...header } = this.#header
            const headerType = _headerType ?? (Object.keys(header).length ? 1 : 0)
            return await generateWAMessageFromContent(jid, { buttonsMessage: { ...header, contentText: this.#body, footerText: this.#footer, buttons: this.#buttons, headerType } }, { userJid, messageId, waUploadToServer: this.#client.waUploadToServer })
        }
        if (this.#mode === 'template') {
            return await generateWAMessageFromContent(jid, { templateMessage: { hydratedTemplate: { hydratedContentText: this.#body, hydratedFooterText: this.#footer, hydratedButtons: this.#buttons } } }, { userJid, messageId, waUploadToServer: this.#client.waUploadToServer })
        }
        const isSingleSelect = this.#buttons.length === 1 && this.#buttons[0].name === 'single_select'
        if (isSingleSelect) {
            const params = JSON.parse(this.#buttons[0].buttonParamsJson)
            return await generateWAMessageFromContent(jid, { listMessage: { title: this.#title, description: this.#body, footerText: this.#footer, buttonText: params.title ?? 'Select', listType: 1, sections: params.sections ?? [] } }, { userJid, messageId, waUploadToServer: this.#client.waUploadToServer })
        }
        const hasMedia = !!(this.#header.imageMessage || this.#header.videoMessage || this.#header.documentMessage)
        const { _headerType, ...headerFields } = this.#header
        const interactiveHeader = Object.keys(this.#header).length ? { hasMediaAttachment: hasMedia, ...headerFields } : undefined
        const nativeFlow = proto.Message.InteractiveMessage?.NativeFlowMessage?.create({ buttons: resolveNativeFlowButtons(this.#buttons), messageParamsJson: Object.keys(this.#params).length ? JSON.stringify(this.#params) : '' })
            ?? { buttons: resolveNativeFlowButtons(this.#buttons), messageParamsJson: '' }
        return await generateWAMessageFromContent(jid, {
            interactiveMessage: {
                header: interactiveHeader,
                body: { text: this.#body },
                footer: { text: this.#footer },
                nativeFlowMessage: nativeFlow,
                ...(this.#title ? { title: this.#title } : {}),
                ...(this.#subtitle ? { subtitle: this.#subtitle } : {})
            }
        }, { userJid, messageId, waUploadToServer: this.#client.waUploadToServer })
    }

    async send(jid, opts = {}) {
        const msg = await this.build(jid, opts)
        const bizNode = getBizBinaryNode(msg.message)
        await this.#client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── Interactive ──────────────────────────────────────────────────────────────
export class Interactive extends BaseBuilder {
    static dispatchKeys = ['interactiveMessage']
    static shortcuts = {
        sendInteractiveMessage: sock => (jid, data, quoted) => new Interactive(sock).from(data).send(jid, q(quoted)),
        sendProductMessage: sock => (jid, data, quoted) => new Interactive(sock).from(data, { __product: true }).send(jid, q(quoted)),
    }

    async send(jid, opts = {}) {
        const i = this.data
        const userJid = this.client.user?.id
        const upload = this.client.waUploadToServer
        let media = null
        if (i.thumbnail) media = await prepareWAMessageMedia({ image: { url: i.thumbnail } }, { upload })
        else if (i.image) media = await prepareWAMessageMedia({ image: i.image }, { upload })
        else if (i.video) media = await prepareWAMessageMedia({ video: i.video }, { upload })
        else if (i.document) media = await prepareWAMessageMedia({ document: i.document }, { upload })
        const bodyText = i.body?.text ?? i.title ?? ''
        const footerText = typeof i.footer === 'string' ? i.footer : (i.footer?.text ?? '')
        const headerTitle = typeof i.header === 'string' ? i.header : (i.header?.title ?? '')
        let nativeFlow = null
        if (i.buttons?.length || i.nativeFlowMessage) {
            const nfm = i.nativeFlowMessage ?? {}
            const rawButtons = i.buttons ?? nfm.buttons ?? []
            nativeFlow = { buttons: resolveNativeFlowButtons(rawButtons), messageParamsJson: nfm.messageParamsJson ?? '' }
        }
        const headerMedia = {}
        if (media?.imageMessage) headerMedia.imageMessage = media.imageMessage
        if (media?.videoMessage) headerMedia.videoMessage = media.videoMessage
        if (media?.documentMessage) headerMedia.documentMessage = media.documentMessage
        const interactive = { body: { text: bodyText }, footer: { text: footerText }, header: { title: headerTitle, hasMediaAttachment: !!media, ...headerMedia }, ...(nativeFlow ? { nativeFlowMessage: nativeFlow } : {}) }
        if (i.contextInfo) interactive.contextInfo = i.contextInfo
        const msg = await generateWAMessageFromContent(jid, { interactiveMessage: interactive }, { userJid, quoted: opts.quoted, waUploadToServer: this.client.waUploadToServer })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── Carousel ─────────────────────────────────────────────────────────────────
export class Carousel extends BaseBuilder {
    #cards = []; #caption = ''; #footer = ''; #cardType = 'HSCROLL_CARDS'
    static #PLACEHOLDER = 'https://placehold.co/600x400/000000/ffffff?text=No+Image'

    static dispatchKeys = ['carouselMessage']
    static shortcuts = {
        sendCarouselMessage: sock => (jid, data, quoted) => {
            const d = norm(data)
            const c = new Carousel(sock)
            if (d.caption) c.setCaption(d.caption)
            if (d.footer) c.setFooter(d.footer)
                ; (d.cards ?? []).forEach(card => {
                    const resolved = card.nativeFlow
                        ? { ...card, nativeFlow: undefined, nativeFlowMessage: { buttons: resolveNativeFlowButtons(Array.isArray(card.nativeFlow) ? card.nativeFlow : [card.nativeFlow]) } }
                        : card
                    c.card(resolved)
                })
            return c.send(jid, q(quoted))
        }
    }

    constructor(client) { super(client) }

    from(data, opts = {}) {
        const d = norm(data, opts)
        if (d.caption) this.setCaption(d.caption)
        if (d.footer) this.setFooter(d.footer)
        if (d.cardType) this.setCardType(d.cardType)
            ; (d.cards ?? []).forEach(card => {
                const resolved = card.nativeFlow
                    ? { ...card, nativeFlow: undefined, nativeFlowMessage: { buttons: resolveNativeFlowButtons(Array.isArray(card.nativeFlow) ? card.nativeFlow : [card.nativeFlow]) } }
                    : card
                this.card(resolved)
            })
        return this
    }

    setCaption(t) { this.#caption = t; return this }
    setFooter(t) { this.#footer = t; return this }
    setCardType(t) { this.#cardType = t; return this }
    card(b) { this.#cards.push(b instanceof Button ? b.toCard() : (b.text || b.url || b.id ? new Button(this.client).reply(b.text ?? '', b.id ?? '').toCard() : b)); return this }

    async send(jid, opts = {}) {
        if (this.#cards.length < 2) throw new Error('Carousel requires at least 2 cards')
        if (this.#cards.length > 10) throw new Error('Carousel max 10 cards')
        const cards = this.#cards.map(c => ({
            ...c,
            header: (c.header?.imageMessage || c.header?.hasMediaAttachment)
                ? c.header
                : { ...c.header, hasMediaAttachment: true, imageMessage: { url: Carousel.#PLACEHOLDER } }
        }))
        const msg = await generateWAMessageFromContent(jid, {
            interactiveMessage: {
                header: { hasMediaAttachment: false },
                body: { text: this.#caption },
                footer: { text: this.#footer },
                carouselMessage: {
                    cards: cards.map(c => ({
                        header: { title: c.header?.title ?? '', hasMediaAttachment: c.header?.hasMediaAttachment ?? false, ...c.header },
                        body: { text: c.body?.text ?? '' },
                        footer: { text: c.footer?.text ?? '' },
                        nativeFlowMessage: { buttons: resolveNativeFlowButtons(c.nativeFlowMessage?.buttons ?? []) }
                    })),
                    messageVersion: 1,
                    carouselCardType: this.#cardType === 'ALBUM_IMAGE' ? 2 : 1
                }
            }
        }, { userJid: this.client.user?.id, waUploadToServer: this.client.waUploadToServer })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── Album ────────────────────────────────────────────────────────────────────
export class Album extends BaseBuilder {
    #items = []; #delay = 1500

    static dispatchKeys = ['albumMessage']
    static shortcuts = {
        sendAlbumMessage: sock => (jid, items, quoted, opts = {}) => sock.sendMessage(jid, { albumMessage: items }, { ...q(quoted), ...opts }),
    }

    image(urlOrBuffer, caption = '') { this.#items.push({ image: typeof urlOrBuffer === 'string' ? { url: urlOrBuffer } : urlOrBuffer, caption }); return this }
    video(urlOrBuffer, caption = '') { this.#items.push({ video: typeof urlOrBuffer === 'string' ? { url: urlOrBuffer } : urlOrBuffer, caption }); return this }
    add(items) { items.forEach(item => this.#items.push(item)); return this }
    setDelay(ms) { this.#delay = ms; return this }

    async send(jid, opts = {}) {
        const items = this.data.albumMessage ? (Array.isArray(this.data.albumMessage) ? this.data.albumMessage : [this.data.albumMessage]) : this.#items
        if (items.length < 2) throw new Error('Album requires at least 2 items')
        const userJid = this.client.user?.id
        const album = await generateWAMessageFromContent(jid, {
            messageContextInfo: { messageSecret: crypto.randomBytes(32) },
            albumMessage: {
                expectedImageCount: items.filter(a => a.image).length,
                expectedVideoCount: items.filter(a => a.video).length
            }
        }, { userJid, messageId: generateMessageIDV2() })
        await this.client.relayMessage(jid, album.message, { messageId: album.key.id })
        for (const item of items) {
            const img = await generateWAMessage(jid, item, { upload: this.client.waUploadToServer, userJid })
            img.message.messageContextInfo = {
                messageSecret: crypto.randomBytes(32),
                messageAssociation: { associationType: 1, parentMessageKey: album.key }
            }
            await this.client.relayMessage(jid, img.message, { messageId: img.key.id })
            await delay(opts.albumDelay ?? this.#delay)
        }
        return album
    }
}

// ─── Poll ─────────────────────────────────────────────────────────────────────
export class Poll extends BaseBuilder {
    #poll = { name: '', values: [], selectableOptionsCount: 1, toAnnouncementGroup: false, hideVoter: false }

    static shortcuts = {
        sendPoll: sock => (jid, name, values, multiSelect = false, opts = {}) =>
            sock.sendMessage(jid, { poll: { name, values, selectableOptionsCount: multiSelect ? 0 : 1 } }, opts),
    }

    name(n) { this.#poll.name = n; return this }
    options(o) { this.#poll.values = o; return this }
    addOption(o) { this.#poll.values.push(o); return this }
    multiSelect(max = 0) { this.#poll.selectableOptionsCount = max; return this }
    quiz(ans) { this.#poll.pollType = 1; this.#poll.correctAnswer = ans; return this }
    setEndTime(t) { this.#poll.endTime = t; return this }

    async send(jid, opts = {}) {
        if (!this.#poll.name) throw new Error('Poll name is required')
        if (this.#poll.values.length < 2) throw new Error('Poll requires at least 2 options')
        return this.client.sendMessage(jid, { poll: this.#poll }, opts)
    }
}

// ─── Payment ──────────────────────────────────────────────────────────────────
export class Payment extends BaseBuilder {
    static dispatchKeys = ['requestPaymentMessage']
    static shortcuts = {
        sendPaymentMessage: sock => (jid, data, quoted) => new Payment(sock).from(data).send(jid, q(quoted)),
    }

    async send(jid, opts = {}) {
        const d = this.data
        const currency = d.currency ?? 'USD'
        const amount = d.amount ?? 0
        const ctx = opts.quoted ? { stanzaId: opts.quoted.key?.id, participant: opts.quoted.key?.participant, quotedMessage: opts.quoted.message } : {}
        const notes = d.note ? { extendedTextMessage: { text: d.note, contextInfo: ctx } } : {}
        const msg = await generateWAMessageFromContent(jid, {
            requestPaymentMessage: {
                expiryTimestamp: d.expiry ?? 0,
                amount1000: amount,
                currencyCodeIso4217: currency,
                requestFrom: d.from ?? '0@s.whatsapp.net',
                noteMessage: notes,
                amount: { value: amount, offset: 1000, currencyCode: currency }
            }
        }, { userJid: this.client.user?.id, waUploadToServer: this.client.waUploadToServer })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── Order ────────────────────────────────────────────────────────────────────
export class Order extends BaseBuilder {
    static dispatchKeys = ['orderMessage']
    static shortcuts = {
        sendOrderMessage: sock => (jid, data, quoted) => new Order(sock).from(data).send(jid, q(quoted)),
    }

    async send(jid, opts = {}) {
        const o = this.data
        const userJid = this.client.user?.id
        const cleanJid = id => { if (!id) return null; const [user] = id.split(':'); return user.includes('@') ? user : `${user}@s.whatsapp.net` }
        const seller = cleanJid(o.sellerJid) ?? cleanJid(userJid) ?? cleanJid(jid) ?? '0@s.whatsapp.net'
        const msg = await generateWAMessageFromContent(jid, {
            orderMessage: {
                orderId: o.orderId ?? `dnuzi${Date.now()}`,
                itemCount: o.itemCount ?? 0,
                status: o.status ?? 1,
                surface: o.surface ?? 1,
                message: o.message,
                orderTitle: o.orderTitle,
                sellerJid: seller,
                token: o.token ?? 'DNUZI_TOKEN',
                totalAmount1000: o.totalAmount1000 ?? 0,
                totalCurrencyCode: o.totalCurrencyCode ?? 'USD',
                messageVersion: o.messageVersion ?? 2,
                ...(o.contextInfo ? { contextInfo: o.contextInfo } : {})
            }
        }, { userJid, quoted: opts.quoted, waUploadToServer: this.client.waUploadToServer })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── Event ────────────────────────────────────────────────────────────────────
export class Event extends BaseBuilder {
    static dispatchKeys = ['eventMessage']
    static shortcuts = { sendEventMessage: sock => (jid, data, quoted) => new Event(sock).from(data).send(jid, q(quoted)) }

    setName(n) { this.data.name = n; return this }
    setDescription(d) { this.data.description = d; return this }
    setLocation(l) { this.data.location = l; return this }
    setJoinLink(l) { this.data.joinLink = l; return this }
    setStartTime(t) { this.data.startDate = t instanceof Date ? t : new Date(t); return this }
    setEndTime(t) { this.data.endDate = t instanceof Date ? t : new Date(t); return this }
    setCanceled(v = true) { this.data.isCanceled = v; return this }
    setReminder(sec) { this.data.hasReminder = true; this.data.reminderOffsetSec = sec; return this }

    async send(jid, opts = {}) {
        const e = this.data
        if (!e.name) throw new Error('Event name is required')
        const startDate = e.startDate instanceof Date ? e.startDate : new Date(e.startDate ?? Date.now())
        const endDate = e.endDate ? (e.endDate instanceof Date ? e.endDate : new Date(e.endDate)) : null
        const msg = await generateWAMessageFromContent(jid, {
            messageContextInfo: { messageSecret: e.messageSecret || crypto.randomBytes(32) },
            eventMessage: {
                isCanceled: e.isCanceled ?? false,
                name: e.name,
                description: e.description ?? '',
                location: e.location ?? { degreesLatitude: 0, degreesLongitude: 0, name: 'Location' },
                joinLink: e.joinLink ?? '',
                startTime: Math.floor(startDate.getTime() / 1000),
                endTime: endDate ? Math.floor(endDate.getTime() / 1000) : undefined,
                extraGuestsAllowed: e.extraGuestsAllowed !== false,
                isScheduleCall: e.isScheduleCall ?? false,
                hasReminder: e.hasReminder ?? false,
                reminderOffsetSec: e.reminderOffsetSec ?? 0
            }
        }, { userJid: this.client.user?.id, quoted: opts.quoted, waUploadToServer: this.client.waUploadToServer })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: [{ tag: 'meta', attrs: { event_type: 'creation' } }, ...(bizNode ? [bizNode] : [])] })
        return msg
    }
}

// ─── StickerPack ──────────────────────────────────────────────────────────────
export class StickerPack extends BaseBuilder {
    static dispatchKeys = ['stickerPack', 'stickerPackMessage']
    static shortcuts = {
        stickerPackMessage: sock => (jid, data, opts = {}) => new StickerPack(sock).from(data, { name: opts.packName, publisher: opts.packPublisher }).send(jid, q(opts.quoted)),
    }

    setStickers(s) { this.data.stickers = s; return this }

    async send(jid, opts = {}) {
        const userJid = this.client.user?.id
        const { quoted, ...passOpts } = opts
        const result = await prepareStickerPackMessage(this.data, { upload: this.client.waUploadToServer, logger: this.client.logger, ...passOpts })
        if (result?.isBatched) {
            let last
            for (let i = 0; i < result.stickerPackMessage.length; i++) {
                const msg = await generateWAMessageFromContent(jid, { stickerPackMessage: result.stickerPackMessage[i] }, { userJid, quoted, waUploadToServer: this.client.waUploadToServer })
                await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id })
                last = msg
                if (i < result.stickerPackMessage.length - 1) await delay(2000)
            }
            return last
        }
        const msg = await generateWAMessageFromContent(jid, { stickerPackMessage: result?.stickerPackMessage ?? result }, { userJid, quoted, waUploadToServer: this.client.waUploadToServer })
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id })
        return msg
    }
}

// ─── VerticalAlbum ────────────────────────────────────────────────────────────
export class VerticalAlbum extends BaseBuilder {
    static dispatchKeys = ['verticalAlbumMessage']
    static shortcuts = {
        sendVerticalAlbumMessage: sock => (jid, data, opts = {}) => new VerticalAlbum(sock).from(data, opts).send(jid, opts)
    }

    async send(jid, opts = {}) {
        const items = this.data.items ?? (Array.isArray(this.data.verticalAlbumMessage) ? this.data.verticalAlbumMessage : [])
        if (!Array.isArray(items) || items.length < 2) throw new Error('VerticalAlbum requires at least 2 items')
        const expiration = String(Date.now() + 30 * 24 * 60 * 60 * 1000)
        const primitives = items.map((item, i) => {
            const kind = item?.type || (item?.video ? 'video' : 'image')
            if (kind === 'video') {
                const v = item.video || item.data || item
                const url = typeof v === 'string' ? v : (v?.url ?? v?.videoUrl ?? '')
                if (!url) throw new Error(`VerticalAlbum item ${i}: video requires a URL`)
                return { media: { url, mime_type: v?.mimeType ?? 'video/mp4', file_length: v?.fileLength ?? 0, duration: v?.duration ?? 0 }, imagine_type: 'ANIMATE', status: { status: 'READY' }, __typename: 'GenAIImaginePrimitive' }
            }
            const img = item?.image || item?.data || item
            const url = typeof img === 'string' ? img : (img?.url ?? img?.highResUrl ?? img?.imageHighResUrl ?? '')
            if (!url) throw new Error(`VerticalAlbum item ${i}: image requires a URL`)
            const w = Number(img?.width ?? 600), h = Number(img?.height ?? 400)
            const media = (u, mw, mh) => ({ url: u, url_fallback: u, mime_type: 'image/png', expiration_timestamp_ms: expiration, width: mw, height: mh })
            return { preview_image: media(url, w, h), full_image: media(url, w, h), dark_mode_preview_image: media(url, w, h), dark_mode_full_image: media(url, w, h), asset_query_status: 'FETCHED', display_mode: 'FULL_WIDTH', full_width: true, __typename: 'GenAIImagePrimitive' }
        })
        const unified = { response_id: crypto.randomUUID(), sections: [{ view_model: { primitives, display_mode: 'FULL_WIDTH', full_width: true, __typename: 'GenAIVStackLayoutViewModel' } }] }
        const msg = await generateWAMessageFromContent(jid, {
            messageContextInfo: { botMetadata: { pluginMetadata: {}, botRenderingConfigMetadata: BOT_RENDERING_CONFIG_METADATA } },
            botForwardedMessage: { message: { richResponseMessage: { messageType: 1, submessages: [], unifiedResponse: { data: Buffer.from(JSON.stringify(unified)) }, contextInfo: { isForwarded: true, forwardingScore: 1, forwardedAiBotMessageInfo: { botJid: '867051314767696@bot' }, forwardOrigin: 4 } } } }
        }, { userJid: this.client.user?.id, waUploadToServer: this.client.waUploadToServer })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── GridImage ────────────────────────────────────────────────────────────────
export class GridImage extends BaseBuilder {
    static dispatchKeys = ['gridImageMessage']
    static shortcuts = {
        sendGridImageMessage: sock => (jid, data, opts = {}) => new GridImage(sock).from(data, opts).send(jid, opts)
    }

    async send(jid, opts = {}) {
        const imageUrls = this.data.imageUrls ?? this.data.images ?? (Array.isArray(this.data.gridImageMessage) ? this.data.gridImageMessage : [])
        if (!Array.isArray(imageUrls) || imageUrls.length < 2) throw new Error('GridImage requires at least 2 images')
        const expiration = String(Date.now() + 30 * 24 * 60 * 60 * 1000)
        const submessages = [{ messageType: 6, gridImageMetadata: { imageUrls } }]
        const sections = imageUrls.map(img => {
            const image = typeof img === 'string' ? { url: img } : img
            const url = image.url ?? image.imageHighResUrl ?? image.highResUrl ?? ''
            const w = Number(image.width ?? 600), h = Number(image.height ?? 400)
            const media = (u, mw, mh) => ({ url: u, url_fallback: u, mime_type: 'image/png', expiration_timestamp_ms: expiration, width: mw, height: mh })
            return { preview_image: media(url, w, h), full_image: media(url, w, h), dark_mode_preview_image: media(url, w, h), dark_mode_full_image: media(url, w, h), asset_query_status: 'FETCHED', __typename: 'GenAIImagePrimitive' }
        })
        const unified = { response_id: crypto.randomUUID(), sections: [{ view_model: { primitives: sections, __typename: 'GenAIGridLayoutViewModel' } }] }
        const msg = await generateWAMessageFromContent(jid, {
            messageContextInfo: { botMetadata: { pluginMetadata: {}, botRenderingConfigMetadata: BOT_RENDERING_CONFIG_METADATA } },
            botForwardedMessage: { message: { richResponseMessage: { messageType: 1, submessages, unifiedResponse: { data: Buffer.from(JSON.stringify(unified)) }, contextInfo: { isForwarded: true, forwardingScore: 1, forwardedAiBotMessageInfo: { botJid: '867051314767696@bot' }, forwardOrigin: 4 } } } }
        }, { userJid: this.client.user?.id, waUploadToServer: this.client.waUploadToServer })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── VideoGrid ────────────────────────────────────────────────────────────────
export class VideoGrid extends BaseBuilder {
    static dispatchKeys = ['videoGridMessage']
    static shortcuts = {
        sendVideoGridMessage: sock => (jid, data, opts = {}) => new VideoGrid(sock).from(data, opts).send(jid, opts)
    }

    async send(jid, opts = {}) {
        const videos = this.data.videos ?? (Array.isArray(this.data.videoGridMessage) ? this.data.videoGridMessage : [])
        if (!Array.isArray(videos) || videos.length < 2) throw new Error('VideoGrid requires at least 2 videos')
        const primitives = videos.map((v, i) => {
            const url = typeof v === 'string' ? v : (v?.url ?? v?.videoUrl ?? v?.reelsUrl ?? '')
            if (!url) throw new Error(`VideoGrid item ${i}: requires a URL`)
            const item = typeof v === 'string' ? {} : v
            return { reels_url: url, reels_title: item.title, thumbnail_url: item.thumbnailUrl ?? item.thumbnail, source_app: item.sourceApp, __typename: 'GenAIVideoPrimitive' }
        })
        const unified = { response_id: crypto.randomUUID(), sections: [{ view_model: { primitives, __typename: 'GenAIGridLayoutViewModel' } }] }
        const msg = await generateWAMessageFromContent(jid, {
            messageContextInfo: { botMetadata: { pluginMetadata: {}, botRenderingConfigMetadata: BOT_RENDERING_CONFIG_METADATA } },
            botForwardedMessage: { message: { richResponseMessage: { messageType: 1, submessages: [], unifiedResponse: { data: Buffer.from(JSON.stringify(unified)) }, contextInfo: { isForwarded: true, forwardingScore: 1, forwardedAiBotMessageInfo: { botJid: '867051314767696@bot' }, forwardOrigin: 4 } } } }
        }, { userJid: this.client.user?.id, waUploadToServer: this.client.waUploadToServer })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── A2UI ─────────────────────────────────────────────────────────────────────
export class A2UI extends BaseBuilder {
    static VERSION = 'v0.9'
    static get CATALOG() { return `https://a2ui.org/specification/${this.VERSION}/catalogs/basic/catalog.json` }
    static dispatchKeys = ['a2uiMessage']
    static shortcuts = {
        sendA2UIMessage: sock => (jid, data, opts = {}) => new A2UI(sock).from(data, opts).send(jid, opts),
        sendA2UI: sock => (jid, components, opts = {}) => new A2UI(sock).addComponents(components).send(jid, opts)
    }

    static text(id, text, { variant = 'body' } = {}) { return { id, component: 'Text', text: String(text), variant } }
    static image(id, input, { variant = 'mediumFeature', fit = 'fill' } = {}) { return { id, component: 'Image', url: '', _raw: input, variant, fit } }
    static button(id, child, action, { variant = 'default' } = {}) { return { id, component: 'Button', child: String(child), action, variant } }
    static column(id, children = [], { justify = 'start', align = 'stretch' } = {}) { return { id, component: 'Column', children: children.map(String), justify, align } }
    static row(id, children = [], { justify = 'start', align = 'stretch' } = {}) { return { id, component: 'Row', children: children.map(String), justify, align } }
    static list(id, children = [], { direction = 'vertical', align = 'stretch' } = {}) { return { id, component: 'List', children: children.map(String), direction, align } }
    static card(id, child) { return { id, component: 'Card', child: String(child) } }
    static divider(id, { axis = 'horizontal' } = {}) { return { id, component: 'Divider', axis } }
    static tabs(id, tabs = []) { return { id, component: 'Tabs', tabs: tabs.map((t, i) => ({ title: String(t.title ?? t.label ?? `Tab ${i + 1}`), child: String(t.child) })) } }

    static surface(components, { surfaceId, catalogId = A2UI.CATALOG, version = A2UI.VERSION } = {}) {
        const id = surfaceId ?? `dnuzi-a2ui-${crypto.randomUUID()}`
        return Buffer.from(JSON.stringify({ version, createSurface: { surfaceId: id, catalogId, sendDataModel: false, components } }), 'utf8')
    }

    static async #resolveImage(input, upload) {
        if (Buffer.isBuffer(input)) { const p = await prepareWAMessageMedia({ image: input }, { upload }); return { url: p.imageMessage?.url ?? '' } }
        if (typeof input === 'string' && input.startsWith('http')) return { url: input }
        if (input?.url) return { url: input.url }
        return { url: '' }
    }

    #components = []; #buttons = []; #surfaceId = `dnuzi-a2ui-${crypto.randomUUID()}`; #fallback = ''

    addComponent(obj) { if (!obj?.id) throw new TypeError('addComponent requires an object with an id'); this.#components.push(obj); return this }
    addComponents(arr) { if (!Array.isArray(arr)) throw new TypeError('addComponents requires an array'); for (const c of arr) this.addComponent(c); return this }
    addText(id, text, opts = {}) { return this.addComponent(A2UI.text(id, text, opts)) }
    addImage(id, input, opts = {}) { return this.addComponent(A2UI.image(id, input, opts)) }
    addColumn(id, children = [], opts = {}) { return this.addComponent(A2UI.column(id, children, opts)) }
    addRow(id, children = [], opts = {}) { return this.addComponent(A2UI.row(id, children, opts)) }
    addList(id, children = [], opts = {}) { return this.addComponent(A2UI.list(id, children, opts)) }
    addCard(id, child) { return this.addComponent(A2UI.card(id, child)) }
    addTabs(id, tabs = []) { return this.addComponent(A2UI.tabs(id, tabs)) }
    addDivider(id, opts = {}) { return this.addComponent(A2UI.divider(id, opts)) }
    addButtonComponent(id, child, action, opts = {}) { return this.addComponent(A2UI.button(id, child, action, opts)) }
    addButton(nameOrShorthand, params = {}) {
        if (!nameOrShorthand) throw new TypeError('addButton requires a name or shorthand object')
        if (typeof nameOrShorthand === 'object') { const [r] = resolveNativeFlowButtons([nameOrShorthand]); this.#buttons.push(r) }
        else this.#buttons.push({ name: nameOrShorthand, buttonParamsJson: typeof params === 'string' ? params : JSON.stringify(params) })
        return this
    }
    setFallback(text) { this.#fallback = String(text); return this }
    setSurfaceId(id) { this.#surfaceId = String(id); return this }

    async send(jid, opts = {}) {
        const d = this.data
        if (d.components?.length) { this.addComponents(d.components); if (d.buttons?.length) for (const b of d.buttons) this.#buttons.push(b) }
        const upload = this.client.waUploadToServer
        const components = this.#components
        if (!components.length) throw new Error('A2UI requires at least one component')
        if (!components.some(c => c.id === 'root')) throw new Error('A2UI components must include one with id "root"')

        // Resolve image components
        const resolved = await Promise.all(components.map(async c => {
            if (c.component !== 'Image' || !c._raw) return c
            const { _raw, ...rest } = c
            const { url } = await A2UI.#resolveImage(_raw, upload)
            return { ...rest, url }
        }))

        const buttons = [...this.#buttons, ...(opts.buttons ?? [])]
        const content = {
            interactiveMessage: {
                header: { hasMediaAttachment: false },
                body: { text: d.body ?? d.text ?? '\u200b' },
                bloksWidget: { uuid: this.#surfaceId, type: 'im_a2ui', data: A2UI.surface(resolved, { surfaceId: this.#surfaceId }), fallback: this.#fallback },
                ...(buttons.length ? { nativeFlowMessage: { messageParamsJson: JSON.stringify(opts.nativeFlowParams ?? {}), buttons, messageVersion: 1 } } : {})
            }
        }
        const msg = await generateWAMessageFromContent(jid, content, { userJid: this.client.user?.id, waUploadToServer: upload })
        const bizNode = getBizBinaryNode(msg.message)
        await this.client.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
        return msg
    }
}

// ─── Auto builders ────────────────────────────────────────────────────────────
// Auto-derive minimal builders for scalar proto message types not covered above
export const buildAutoBuilders = handBuiltKeys => {
    const result = []
    try {
        const fields = proto.Message?.fields ?? {}
        for (const [fieldName, fd] of Object.entries(fields)) {
            if (fd.type !== 'msg') continue
            const sub = proto.Message[fd.msgType]
            if (!sub?.fields) continue
            if (sub.fields?.message?.msgType === 'Message') continue
            const inputKey = fieldName.replace(/Message$/, '')
            if (handBuiltKeys.has(inputKey) || handBuiltKeys.has(fieldName)) continue
            const className = inputKey.charAt(0).toUpperCase() + inputKey.slice(1)
            const BuilderClass = class extends BaseBuilder {
                static dispatchKeys = [fieldName, ...(fieldName !== inputKey ? [inputKey] : [])]
                async send(jidArg, optsArg = {}) {
                    const msg = await generateWAMessageFromContent(jidArg, { [fieldName]: this.data }, { userJid: this.client.user?.id, quoted: optsArg.quoted, waUploadToServer: this.client.waUploadToServer })
                    const bizNode = getBizBinaryNode(msg.message)
                    await this.client.relayMessage(jidArg, msg.message, { messageId: msg.key.id, additionalNodes: bizNode ? [bizNode] : [] })
                    return msg
                }
            }
            Object.defineProperty(BuilderClass, 'name', { value: className })
            result.push(BuilderClass)
        }
    } catch (_) { /* proto reflection not available */ }
    return result
}

let _autoBuilders = null
export const getAutoBuilders = (handBuilt, messageHandlerKeys = []) => {
    if (_autoBuilders) return _autoBuilders
    const handBuiltKeys = new Set([
        ...messageHandlerKeys,
        ...handBuilt.flatMap(B =>
            B?.dispatchKeys?.length ? B.dispatchKeys : B?.name ? [B.name.replace(/Builder$/, '').toLowerCase()] : []
        )
    ])
    _autoBuilders = buildAutoBuilders(handBuiltKeys)
    return _autoBuilders
}
