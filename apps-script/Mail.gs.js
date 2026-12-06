// Purchase email queue. The Worker owns email_queue; we only render by kind, send and report status.
//   purchase_welcome  registrable purchase: register with the same email + phone
//   purchase_added    purchase auto-claimed for an existing account: access added, log in

function appBase_() {
  return requireProp('APP_URL').replace(/#.*$/, '');
}

function welcomeEmail(item) {
  var p = item.payload || {};
  var name = p.name || item.name || 'Pelanggan';
  var pkg = p.package_name || p.package || item.package_name || 'HDM Booster';
  var link = appBase_() + '#/daftar';
  var body = [
    'Salam ' + name + ',',
    '',
    'Terima kasih kerana menyertai ' + pkg + '. Pembelian anda telah kami terima.',
    '',
    'Langkah seterusnya: daftar akaun anda di pautan ini:',
    link,
    '',
    'Penting: daftar menggunakan emel dan nombor telefon yang SAMA seperti yang anda gunakan semasa membeli di BCL, supaya akses anda diaktifkan secara automatik.',
    '',
    'Jika perlukan bantuan, hubungi kami di WhatsApp: https://wa.me/' + SUPPORT_WA,
    '',
    'Terima kasih,',
    'Pasukan HDM Booster'
  ].join('\n');
  return { subject: 'Selamat datang ke ' + pkg + ' - daftar akaun anda', body: body };
}

/** Repeat buyer: the purchase was added to the account that already uses this email + phone. */
function addedEmail(item) {
  var p = item.payload || {};
  var name = p.name || item.name || 'Pelanggan';
  var pkg = p.package_name || p.package || item.package_name || 'HDM Booster';
  var body = [
    'Salam ' + name + ',',
    '',
    'Akses baharu telah ditambah ke akaun anda: ' + pkg + (p.order_ref ? ' (order ' + p.order_ref + ')' : '') + '.',
    '',
    'Anda tidak perlu mendaftar semula. Log masuk dengan akaun sedia ada di pautan ini:',
    appBase_() + '#/masuk',
    '',
    'Kandungan baharu akan dipaparkan dalam aplikasi selepas anda log masuk.',
    '',
    'Jika perlukan bantuan, hubungi kami di WhatsApp: https://wa.me/' + SUPPORT_WA,
    '',
    'Terima kasih,',
    'Pasukan HDM Booster'
  ].join('\n');
  return { subject: 'Akses baharu telah ditambah ke akaun anda - HDM Booster', body: body };
}

/** Password reset: the Worker put the Firebase reset link in item.body. */
function resetEmail(item) {
  var link = String(item.body || '');
  var body = [
    'Salam,',
    '',
    'Kami terima permintaan untuk tetapkan semula kata laluan akaun HDM Booster anda.',
    '',
    'Tekan pautan ini untuk tetapkan kata laluan baharu (sah selama 1 jam):',
    link,
    '',
    'Jika anda tidak membuat permintaan ini, abaikan emel ini. Kata laluan anda tidak akan berubah.',
    '',
    'Perlukan bantuan? WhatsApp: https://wa.me/' + SUPPORT_WA,
    '',
    'Terima kasih,',
    'Pasukan HDM Booster'
  ].join('\n');
  return { subject: 'Tetapkan semula kata laluan - HDM Booster', body: body };
}

/** Text for a queued item by kind (unknown kinds fall back to the welcome text). */
function renderEmail(item) {
  if (item && item.kind === 'password_reset') {
    if (!item.body) throw new Error('password_reset without link');
    return resetEmail(item);
  }
  return item && item.kind === 'purchase_added' ? addedEmail(item) : welcomeEmail(item);
}

/** Trigger entry (every 30 min): waits up to 30 s for the script lock, then runs the queue. */
function processEmailQueueTrigger() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    processEmailQueue_();
  } finally {
    lock.releaseLock();
  }
}

/**
 * One NON-blocking attempt right after a new purchase (webhook / poll / reprocess): if another run holds the
 * lock, skip; the trigger sends the email within 30 minutes. Never delays the webhook answer on a busy lock.
 */
function tryProcessEmailQueueNow_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return false;
  try {
    processEmailQueue_();
  } finally {
    lock.releaseLock();
  }
  return true;
}

/**
 * Deliver one email through the first channel that works: Brevo (BREVO_API_KEY + BREVO_SENDER_EMAIL, ~300/day free),
 * Mailjet (MAILJET_API_KEY + MAILJET_SECRET_KEY + MAILJET_SENDER_EMAIL, ~200/day free), then Gmail (MailApp,
 * ~100/day). Returns 'sent', or 'later' when every channel is out of quota (item stays pending).
 * Throws on a permanent failure (bad address etc.), which the caller records as failed.
 * `env` is injectable for tests: {brevoKey, brevoSender, mjKey, mjSecret, mjSender, fetch(url, opts) -> {code, text},
 * mailQuota(), mailSend(m)}.
 */
function deliverEmail_(msg, env) {
  var brevoErr = null;
  var mjErr = null;
  if (env.brevoKey && env.brevoSender) {
    var res = env.fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'api-key': env.brevoKey, accept: 'application/json' },
      payload: JSON.stringify({
        sender: { name: 'HDM Booster', email: env.brevoSender },
        to: [{ email: msg.to }],
        subject: msg.subject,
        textContent: msg.body
      }),
      muteHttpExceptions: true
    });
    if (res.code >= 200 && res.code < 300) return 'sent';
    brevoErr = 'Brevo HTTP ' + res.code + ': ' + String(res.text || '').slice(0, 200);
    // a bad recipient is permanent; anything else (quota 402/429, auth, outage) falls back to Gmail
    if (res.code === 400 && /email|recipient/i.test(String(res.text || '')) && !/sender/i.test(String(res.text || ''))) {
      throw new Error(brevoErr);
    }
  }
  if (env.mjKey && env.mjSecret && env.mjSender) {
    var mj = env.fetch('https://api.mailjet.com/v3.1/send', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Basic ' + env.b64(env.mjKey + ':' + env.mjSecret) },
      payload: JSON.stringify({
        Messages: [{
          From: { Email: env.mjSender, Name: 'HDM Booster' },
          To: [{ Email: msg.to }],
          Subject: msg.subject,
          TextPart: msg.body
        }]
      }),
      muteHttpExceptions: true
    });
    var mjText = String(mj.text || '');
    if (mj.code >= 200 && mj.code < 300 && !/"Status"\s*:\s*"error"/.test(mjText)) return 'sent';
    mjErr = 'Mailjet HTTP ' + mj.code + ': ' + mjText.slice(0, 200);
    // an invalid recipient is permanent; quota, auth, unvalidated sender etc. fall back to Gmail
    if (/"ErrorCode"\s*:\s*"(mj-0013|send-0003)"/.test(mjText) || (mj.code === 400 && /"To\[0\]\.Email"|invalid email/i.test(mjText))) {
      throw new Error(mjErr);
    }
  }
  if (env.mailQuota() > 5) {
    env.mailSend({ to: msg.to, subject: msg.subject, body: msg.body, name: 'HDM Booster' });
    return 'sent';
  }
  if (brevoErr || mjErr) console.error('email: ' + [brevoErr, mjErr].filter(Boolean).join('; ') + '; Gmail quota used up, will retry');
  return 'later';
}

function mailEnv_() {
  return {
    brevoKey: prop('BREVO_API_KEY'),
    brevoSender: prop('BREVO_SENDER_EMAIL'),
    mjKey: prop('MAILJET_API_KEY'),
    mjSecret: prop('MAILJET_SECRET_KEY'),
    mjSender: prop('MAILJET_SENDER_EMAIL'),
    b64: function (s) { return Utilities.base64Encode(s); },
    fetch: function (url, opts) {
      var r = UrlFetchApp.fetch(url, opts);
      return { code: r.getResponseCode(), text: r.getContentText() };
    },
    mailQuota: function () { return MailApp.getRemainingDailyQuota(); },
    mailSend: function (m) { MailApp.sendEmail(m); }
  };
}

/** Unlocked inner worker: callers must hold the script lock (the two functions above). */
function processEmailQueue_() {
  var env = mailEnv_();
  for (var round = 0; round < 10; round++) { // up to 200 per run; stops early when the queue or quota runs out
    var items = workerData('GET', '/internal/email-queue?limit=20');
    var list = (items && items.items) || items || [];
    if (!list.length) return;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var outcome;
      var failMsg = null;
      try {
        var m = renderEmail(it);
        outcome = deliverEmail_({ to: it.to_email || it.email, subject: m.subject, body: m.body }, env);
      } catch (err) {
        outcome = 'failed';
        failMsg = String(err).slice(0, 500);
      }
      if (outcome === 'later') return; // out of quota everywhere: leave the rest pending for the next run
      setQueueStatus(it.id, outcome === 'sent' ? 'sent' : 'failed', failMsg);
    }
    if (list.length < 20) return;
  }
}

/** Never throws; a failed status write is logged (a sent-but-unmarked row may be re-sent, so make it visible). */
function setQueueStatus(id, status, error) {
  try {
    var r = workerCall('POST', '/internal/email-queue/' + encodeURIComponent(id), { status: status, error: error });
    if (!r || r.ok !== true) logBcl(null, 'error', 'email-queue ' + id + ' status ' + status + ' not saved: ' + (r && (r.reason || r.message)));
  } catch (e) {
    try { logBcl(null, 'error', 'email-queue ' + id + ' status ' + status + ' threw: ' + e); } catch (e2) { /* ignore */ }
  }
}
