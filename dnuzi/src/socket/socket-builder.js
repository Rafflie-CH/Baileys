/**
 * src/socket/socket-builder.js
 * Wraps makeCommunitiesSocket with the fluent message builder layer.
 * — CJS-compatible: zero top-level await
 */

import crypto from 'crypto'
import { makeCommunitiesSocket } from './business-communities.js'
import {
    buildDispatch, buildPlugins, norm, handleGroupStatus, handleStatusMention,
    handlePollResult, handleNativeFlow, PRIMITIVE_SHORTCUTS, HANDLER_SHORTCUTS,
    getAutoBuilders, BaseBuilder,
    Button, Interactive, Carousel, Album, Poll, Payment, Order, Event,
    StickerPack, VerticalAlbum, GridImage, VideoGrid, A2UI,
    resolveNativeFlowButtons
} from '../foundation/builders.js'
import { attachAIRich } from '../foundation/ai-rich.js'
import { generateMessageIDV2 } from '../utils/wa-protocol-core.js'
import { generateWAMessageFromContent } from '../utils/message-compose.js'

const ALL_BUILDERS = [Button, Interactive, Carousel, Album, Poll, Payment, Order, Event, StickerPack, VerticalAlbum, GridImage, VideoGrid, A2UI]

export const makeMessageBuilderSocket = (config) => {
    const sock = makeCommunitiesSocket(config)
    const _send = sock.sendMessage.bind(sock)

    const ALL_BUILDERS_FINAL = [...ALL_BUILDERS, ...getAutoBuilders(ALL_BUILDERS)]

    const DISPATCH = buildDispatch(ALL_BUILDERS_FINAL, {
        groupStatus: (sock, jid, content, opts, cfg) => handleGroupStatus(sock, jid, norm(content.groupStatus), cfg),
        statusMentionMessage: (sock, jid, content, opts, cfg) => handleStatusMention(sock, jid, norm(content.statusMentionMessage), cfg),
        pollResultMessage: (sock, jid, content) => handlePollResult(sock, jid, norm(content.pollResultMessage))
    })

    const PLUGINS = buildPlugins(ALL_BUILDERS_FINAL, { ...PRIMITIVE_SHORTCUTS, ...HANDLER_SHORTCUTS })

    const result = { ...sock }

    // Attach all plugin shortcuts (sendText, sendImage, sendPoll, etc.)
    for (const [name, factory] of Object.entries(PLUGINS)) result[name] = factory(result, config)

    // ─── Patched sendMessage ───────────────────────────────────────────────────
    result.sendMessage = async (jid, content, options = {}) => {
        if (!options.relay) {
            options.relay = async (message, relayOptions) =>
                result.relayMessage(jid, message, relayOptions)
        }

        // AI Rich intercept
        const aiData = content.aiRich ?? content.airich ?? content.richResponse ?? content.AIRich ?? content.richMessage
        if (aiData) {
            return result.sendRichFromObject(jid, Array.isArray(aiData) ? { ...content, parts: aiData } : { ...content, ...aiData }, options)
        }

        // Dispatch known builder keys
        for (const [key, handler] of Object.entries(DISPATCH)) {
            if (key in content) return handler(result, jid, content, options, config)
        }

        // Legacy templateButtons → nativeFlow upgrade
        if (content.templateButtons) {
            return result.sendMessage(jid, {
                text: content.text ?? content.caption ?? '',
                footer: content.footer,
                ...(content.image ? { image: content.image } : {}),
                nativeFlow: content.templateButtons.map(b =>
                    b.url ? { text: b.text, url: b.url }
                        : b.call ? { text: b.text, call: b.call }
                        : { text: b.text, id: b.id }
                )
            }, options)
        }

        // Chat theme shortcut
        if (content.chatTheme) {
            return result.setChatTheme(jid, content.chatTheme, options)
        }

        // cards shorthand → carouselMessage
        if (content.cards && !content.carouselMessage) {
            return result.sendMessage(jid, {
                carouselMessage: { caption: content.text ?? content.caption ?? '', footer: content.footer, cards: content.cards }
            }, options)
        }

        // nativeFlow shorthand → interactive
        if (content.nativeFlow && !content.interactiveMessage) {
            return handleNativeFlow(result, jid, content, options)
        }

        // AI label injection
        const { ai, aiLabel: contentAiLabel, ...cleanContent } = content
        const isAi = !!(ai ?? contentAiLabel ?? options.aiLabel ?? options.ai ?? config.aiLabel)
        if (isAi) {
            const secret = cleanContent.messageContextInfo?.messageSecret || crypto.randomBytes(32)
            cleanContent.messageContextInfo = {
                ...(cleanContent.messageContextInfo || {}),
                messageSecret: secret,
                supportPayload: JSON.stringify({
                    version: 2,
                    is_ai_message: true,
                    should_show_system_message: true,
                    ticket_id: crypto.randomBytes(16).toString('hex')
                })
            }
        }

        const { relay: _relay, ...safeContent } = isAi ? cleanContent : content
        return _send(jid, safeContent, { ...options, aiLabel: isAi })
    }

    // sendAsMimic — send a message appearing to come from another user
    result.sendAsMimic = async (jid, content, mimicJid, options = {}) => {
        if (!options.admin && !options.mimicPermission) throw new Error('sendAsMimic requires admin: true')
        const msgId = generateMessageIDV2(sock.user?.id)
        const full = await generateWAMessageFromContent(jid, content, { userJid: sock.user?.id, ...options })
        full.key = { remoteJid: jid, fromMe: false, id: msgId, participant: mimicJid }
        await sock.relayMessage(jid, full.message, { messageId: msgId, ...(options.additionalAttributes ? { additionalAttributes: options.additionalAttributes } : {}) })
        return full
    }

    // sendStatus — send to status@broadcast with statusJidList
    result.sendStatus = async (content, options = {}) => {
        const provided = options.statusJidList || content?.statusJidList || sock.statusJidList || []
        if (!provided.length) throw new Error('sendStatus requires statusJidList')
        return result.sendMessage('status@broadcast', { ...content, status: true }, { ...options, broadcast: true, statusJidList: provided })
    }

    // Attach AIRich methods and return fuzzy-proxy-wrapped result
    return attachAIRich(result, config)
}
