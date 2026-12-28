const { processChatMessage } = require('../services/chatService');

const MAX_MESSAGE_LENGTH = 800;
const MAX_HISTORY_ITEMS = 12;
const MAX_HISTORY_CONTENT_LENGTH = 1200;

exports.sendMessage = async (req, res) => {
  const startedAt = Date.now();
  try {
    const body = req.body || {};
    const { message, history } = body;

    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Pesan tidak boleh kosong.',
        data: null,
      });
    }

    const cleanMessage = message.trim();
    if (cleanMessage.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Pesan maksimal ${MAX_MESSAGE_LENGTH} karakter.`,
        data: null,
      });
    }

    let validatedHistory = [];
    if (history !== undefined && history !== null) {
      if (!Array.isArray(history)) {
        return res.status(400).json({
          success: false,
          message: 'Riwayat percakapan (history) harus berupa array.',
          data: null,
        });
      }
      if (history.length > MAX_HISTORY_ITEMS) {
        return res.status(400).json({
          success: false,
          message: `Riwayat percakapan maksimal ${MAX_HISTORY_ITEMS} pesan.`,
          data: null,
        });
      }

      for (const item of history) {
        if (!item || typeof item !== 'object') {
          return res.status(400).json({
            success: false,
            message: 'Format item pada riwayat percakapan tidak valid.',
            data: null,
          });
        }
        if (item.role !== 'user' && item.role !== 'assistant') {
          return res.status(400).json({
            success: false,
            message: 'Role pada riwayat percakapan hanya boleh "user" atau "assistant".',
            data: null,
          });
        }
        if (typeof item.content !== 'string' || !item.content.trim()) {
          return res.status(400).json({
            success: false,
            message: 'Konten setiap item riwayat percakapan tidak boleh kosong.',
            data: null,
          });
        }
        if (item.content.length > MAX_HISTORY_CONTENT_LENGTH) {
          return res.status(400).json({
            success: false,
            message: `Konten tiap riwayat percakapan maksimal ${MAX_HISTORY_CONTENT_LENGTH} karakter.`,
            data: null,
          });
        }
        validatedHistory.push({
          role: item.role,
          content: item.content.trim(),
        });
      }
    }

    const result = await processChatMessage({
      user: req.user,
      message: cleanMessage,
      history: validatedHistory,
    });

    return res.status(200).json({
      success: true,
      message: 'OK',
      data: result,
    });
  } catch (error) {
    const isProviderError = Boolean(error && error.isAiProviderError);
    if (isProviderError) {
      console.error(
        JSON.stringify({
          event: 'ai_chat_provider_error',
          user_id: String(req.user?.id || ''),
          role: String(req.user?.role || '').toUpperCase(),
          status: error.status || 502,
          detail: String(error.message || '').slice(0, 280),
          latency_ms: Date.now() - startedAt,
        })
      );
    } else {
      console.error('[Chat] Error in sendMessage:', error);
    }
    return res.status(isProviderError ? 502 : 500).json({
      success: false,
      message: isProviderError
        ? 'Layanan asisten AI sedang tidak tersedia. Silakan coba beberapa saat lagi.'
        : 'Gagal memproses pesan chatbot.',
      data: null,
    });
  }
};
