const { generateReply } = require('../services/chatbotService');

exports.ask = async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    if (!message) {
      return res.status(400).json({
        status: 'error',
        message: 'Pesan tidak boleh kosong.',
      });
    }
    if (message.length > 500) {
      return res.status(400).json({
        status: 'error',
        message: 'Pesan maksimal 500 karakter.',
      });
    }

    const result = await generateReply(message, req);
    return res.status(200).json({
      status: 'success',
      data: result,
    });
  } catch (error) {
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan saat memproses pesan chatbot.',
    });
  }
};