import express from 'express';
import { dbManager } from './db.js';

const app = express();

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ limit: '20mb', extended: true }));

// Rewrite requests missing /api prefix for API routes
app.use((req, res, next) => {
  if (
    !req.path.startsWith('/api/') &&
    (req.path.startsWith('/auth/') ||
      req.path.startsWith('/user/') ||
      req.path.startsWith('/admin/') ||
      req.path.startsWith('/support/') ||
      req.path.startsWith('/crypto-addresses'))
  ) {
    req.url = '/api' + req.url;
  }
  next();
});

// Security Headers & Reputation Best Practices
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Robots.txt for SEO & Security Audit Compliance
app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nSitemap: ${req.protocol}://${req.get('host')}/sitemap.xml`);
});

// Sitemap.xml
app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml');
  const host = `${req.protocol}://${req.get('host')}`;
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${host}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`);
});

// Helper auth middleware extractor
const getAuthUser = async (req: express.Request) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) return null;
  let token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const cleanToken = token.replace(/^token-+/, '');
  return (
    (await dbManager.findUserByIdAsync(cleanToken)) ||
    (await dbManager.findUserByIdAsync(token)) ||
    (await dbManager.findUserByEmailAsync(cleanToken)) ||
    (await dbManager.findUserByEmailAsync(token)) ||
    null
  );
};

// --- API ROUTES ---

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Auth: Register
const handleRegister = async (req: express.Request, res: express.Response) => {
  try {
    const { fullName, email, phone, password, accountPin } = req.body || {};
    if (!fullName || !email) {
      return res.status(400).json({ error: 'Full name and email address are required.' });
    }

    const result = await dbManager.createUserAsync({
      fullName,
      email,
      phone: phone || '',
      password: password || 'password123',
      accountPin
    });
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Registration failed.' });
  }
};
app.post('/api/auth/register', handleRegister);
app.post('/auth/register', handleRegister);

// Auth: Login
const handleLogin = async (req: express.Request, res: express.Response) => {
  try {
    const { email, password } = req.body || {};
    if (!email) {
      return res.status(400).json({ error: 'Email or account number is required.' });
    }

    const result = await dbManager.loginUserAsync(email, password || 'password123');
    res.json(result);
  } catch (err: any) {
    res.status(401).json({ error: err.message || 'Authentication failed.' });
  }
};
app.post('/api/auth/login', handleLogin);
app.post('/auth/login', handleLogin);

// Auth: Get Current User
const handleAuthMe = async (req: express.Request, res: express.Response) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.json({ user });
};
app.get('/api/auth/me', handleAuthMe);
app.get('/auth/me', handleAuthMe);

// User: Get Profile
const handleGetProfile = async (req: express.Request, res: express.Response) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.json({ user });
};
app.get('/api/user/profile', handleGetProfile);
app.get('/user/profile', handleGetProfile);

// User: Update Profile
const handleProfileUpdate = async (req: express.Request, res: express.Response) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const updatedUser = dbManager.updateUserProfile(user.id, req.body);
    res.json({ user: updatedUser });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update profile.' });
  }
};
app.patch('/api/user/profile', handleProfileUpdate);
app.put('/api/user/profile', handleProfileUpdate);

// User: Change Password
app.post('/api/user/change-password', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const { oldPassword, newPassword } = req.body;
    dbManager.changePassword(user.id, oldPassword, newPassword);
    res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to change password.' });
  }
});

// User: Account Lookup
app.get('/api/user/account-lookup/:accNo', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  const accUser = (await dbManager.findUserByAccountNumberAsync(req.params.accNo)) || (await dbManager.findUserByEmailAsync(req.params.accNo));
  if (accUser) {
    res.json({ found: true, fullName: accUser.fullName, accountNumber: accUser.accountNumber });
  } else {
    res.json({ found: false });
  }
});

// User: Send Transfer
app.post('/api/user/transfer', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const { destinationCountry, destinationBank, recipientInput, recipientName, amount, fourDigitCode, note } = req.body;
    if (!recipientInput || !amount) {
      return res.status(400).json({ error: 'Recipient account number and transfer amount are required.' });
    }

    const result = await dbManager.createTransferAsync(user, {
      destinationCountry,
      destinationBank,
      recipientInput,
      recipientName,
      amount: Number(amount),
      fourDigitCode,
      note
    });
    res.json({
      message: 'Transfer request submitted successfully in Pending status.',
      updatedUser: result.sender,
      transaction: result.transaction
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Transfer failed.' });
  }
});

// User: Wire Withdrawal
app.post('/api/user/withdraw', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const { bankName, routingNumber, accountNumber, accountHolderName, amount, fourDigitCode, note } = req.body;
    const result = await dbManager.createWithdrawalAsync(user, {
      bankName,
      routingNumber,
      accountNumber,
      accountHolderName,
      amount: Number(amount),
      fourDigitCode,
      note
    });
    res.json({
      message: 'Withdrawal processed successfully.',
      updatedUser: result.user,
      transaction: result.transaction
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Withdrawal failed.' });
  }
});

// User: Virtual Cards
app.get('/api/user/cards', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  const cards = await dbManager.getUserVirtualCardsAsync(user.id);
  res.json({ cards });
});

app.post('/api/user/cards', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const card = await dbManager.createVirtualCardAsync(user.id, req.body || {});
    res.status(201).json({ card });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to issue virtual card.' });
  }
});

app.patch('/api/user/cards/:cardId/toggle', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const card = await dbManager.toggleVirtualCardStatusAsync(user.id, req.params.cardId);
    res.json({ card });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to toggle card status.' });
  }
});

// User: Bill Payments
app.get('/api/user/bills', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  const bills = dbManager.getUserBillPayments(user.id);
  res.json({ bills });
});

app.post('/api/user/bills/pay', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const result = await dbManager.payBillAsync(user, req.body);
    res.json({ message: 'Bill payment processed successfully.', updatedUser: result.user, billPayment: result.billPayment, transaction: result.transaction });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Bill payment failed.' });
  }
});

// Auth: Password Reset Request & Reset Execution
app.post('/api/auth/reset-password/request', (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email address is required.' });
    const result = dbManager.requestPasswordReset(email);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Password reset request failed.' });
  }
});

app.post('/api/auth/reset-password/verify', (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({ error: 'Email, verification code, and new password are required.' });
    }
    const result = dbManager.verifyAndResetPassword(email, code, newPassword);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Password reset verification failed.' });
  }
});

// Support Tickets: Get List
app.get('/api/support/tickets', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const tickets = user.role === 'admin' 
    ? dbManager.getSupportTickets()
    : dbManager.getSupportTickets(user.id);
  res.json({ tickets });
});

// Support Tickets: Create New
app.post('/api/support/tickets', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const { subject, category, priority, message, images } = req.body;
    if (!subject || !message) {
      return res.status(400).json({ error: 'Subject and message are required.' });
    }
    const ticket = await dbManager.createSupportTicketAsync(user, { subject, category, priority, message, images });
    res.status(201).json({ ticket });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create support ticket.' });
  }
});

// Support Tickets: Reply
app.post('/api/support/tickets/:id/reply', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const { message, images } = req.body;
    if (!message && (!images || images.length === 0)) {
      return res.status(400).json({ error: 'Message content is required.' });
    }
    const ticket = await dbManager.replySupportTicketAsync(req.params.id, user, message || 'Attached file', images);
    res.json({ ticket });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to reply to ticket.' });
  }
});

// Support Tickets: Mark as Read
app.post('/api/support/tickets/:id/read', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const role = user.role === 'admin' ? 'admin' : 'user';
    const ticket = dbManager.markSupportTicketRead(req.params.id, role);
    res.json({ ticket });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to mark ticket as read.' });
  }
});

app.patch('/api/support/tickets/:id/read', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const role = user.role === 'admin' ? 'admin' : 'user';
    const ticket = dbManager.markSupportTicketRead(req.params.id, role);
    res.json({ ticket });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to mark ticket as read.' });
  }
});

// Support Configuration Endpoint
export const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'svbcustomerservice@outlook.com';

app.get('/api/config/support', (req, res) => {
  res.json({
    supportEmail: SUPPORT_EMAIL,
    phone: '1-800-555-SVB-BANK',
    operatingHours: '24/7 Operations Desk',
    headquarters: '3003 Tasman Drive, Santa Clara, CA 95054'
  });
});

// General Contact Submission Endpoint
app.post('/api/contact', async (req, res) => {
  try {
    const { name, email, subject, message, accountNumber } = req.body || {};
    if (!message || (!email && !name)) {
      return res.status(400).json({ error: 'Name, email, and message are required.' });
    }

    const authUser = await getAuthUser(req);
    const senderUser = authUser || dbManager.findUserByEmail(email) || {
      id: `guest-${Date.now()}`,
      email: email || 'guest@client.svb',
      fullName: name || 'Guest Client',
      role: 'user' as const,
      accountNumber: accountNumber || 'N/A',
      balance: 0,
      tier: 'Standard',
      accountStatus: 'active' as const,
      createdAt: new Date().toISOString()
    };

    const ticket = dbManager.createSupportTicket(senderUser as any, {
      subject: subject || `Public Support Inquiry from ${name || email}`,
      category: 'General',
      priority: 'Medium',
      message: `[Contact Form Submission via Website]\nSender: ${name || 'N/A'} <${email || 'N/A'}>\nAccount: ${accountNumber || senderUser.accountNumber || 'N/A'}\nDestination Desk: ${SUPPORT_EMAIL}\n\nMessage:\n${message}`
    });

    res.status(201).json({
      success: true,
      message: `Your message has been routed to our Official Support Desk at ${SUPPORT_EMAIL}. A compliance specialist will review your request promptly.`,
      ticketNumber: ticket.ticketNumber,
      destinationEmail: SUPPORT_EMAIL
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to process contact submission.' });
  }
});

// Support Tickets: Update Status (Admin)
app.patch('/api/support/tickets/:id/status', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }
  try {
    const { status } = req.body;
    const ticket = dbManager.updateTicketStatus(req.params.id, status, user);
    res.json({ ticket });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update ticket status.' });
  }
});

// User: Submit Tier 3 Verification
app.post('/api/user/verification', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const result = await dbManager.submitVerificationAsync(user, req.body || {});
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to submit verification.' });
  }
});

// Admin: Get Tier 3 VIP Verifications
app.get('/api/admin/verifications', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  try {
    const verifications = await dbManager.getVerificationsAsync();
    res.json({ verifications });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to get verifications.' });
  }
});

// Admin: Approve Tier 3 Verification
app.post('/api/admin/verifications/:id/approve', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  try {
    const { notes } = req.body;
    const result = await dbManager.approveVerificationAsync(user, req.params.id, notes);
    res.json({ message: 'Tier 3 verification approved.', ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to approve verification.' });
  }
});

// Admin: Reject Tier 3 Verification
app.post('/api/admin/verifications/:id/reject', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  try {
    const { reason } = req.body;
    const result = await dbManager.rejectVerificationAsync(user, req.params.id, reason);
    res.json({ message: 'Tier 3 verification rejected.', ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to reject verification.' });
  }
});

// User: Transactions (Only user's own transactions)
app.get('/api/user/transactions', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const transactions = dbManager.getUserTransactions(user.id);
  res.json({ transactions });
});

// User: Notifications
app.get('/api/user/notifications', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const notifications = dbManager.getUserNotifications(user.id);
  res.json({ notifications });
});

// User: Mark Notifications as Read
app.post('/api/user/notifications/mark-read', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  dbManager.markNotificationsRead(user.id);
  res.json({ success: true });
});

// Admin: Search Users by email or account number
app.get('/api/admin/users/search', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. SVB Review privilege required.' });
  }

  const query = (req.query.q as string) || '';
  const users = await dbManager.searchUsersAsync(query);

  if (query.trim()) {
    dbManager.addAuditLog({
      adminId: user.id,
      adminEmail: user.email,
      action: 'USER_SEARCHED',
      targetEmail: query,
      targetAccountNumber: 'N/A',
      description: `Admin searched user records with query: "${query}"`,
      details: { resultCount: users.length }
    });
  }

  res.json({ users });
});

// Admin: Get All Users
app.get('/api/admin/users', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. SVB Review privilege required.' });
  }
  const query = (req.query.q as string) || '';
  const users = await dbManager.searchUsersAsync(query);
  res.json({ users });
});

// Admin: Process Deposit Entry
app.post('/api/admin/deposit', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. SVB Review privilege required.' });
  }

  try {
    let { userId, userEmail, accountNumber, amount, currency, description, reference } = req.body;
    if (!userEmail && !accountNumber && userId) {
      const u = await dbManager.findUserByIdAsync(userId);
      if (u) {
        userEmail = u.email;
        accountNumber = u.accountNumber;
      }
    }
    if ((!userEmail && !accountNumber) || !amount) {
      return res.status(400).json({ error: 'User email or account number, and amount are required.' });
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: 'Deposit amount must be a positive number.' });
    }

    const result = await dbManager.createDepositAsync(
      {
        userId,
        userEmail,
        accountNumber,
        amount: numAmount,
        currency: currency || 'USD',
        description: description || 'Admin Balance Deposit',
        reference: reference || ''
      },
      user
    );

    res.status(200).json({
      message: 'Deposit processed successfully',
      updatedUser: result.user,
      user: result.user,
      transaction: result.transaction
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to process deposit.' });
  }
});

// Admin: Get Audit Logs
app.get('/api/admin/audit-logs', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  res.json({ auditLogs: dbManager.getAuditLogs() });
});

// Admin: Get All System Transactions
app.get('/api/admin/transactions', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  const transactions = await dbManager.getAllTransactionsAsync();
  res.json({ transactions });
});

// Admin: Get Pending Transactions specifically (status == 'Pending')
app.get('/api/admin/pending-transactions', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  const transactions = await dbManager.getPendingTransactionsAsync();
  res.json({ transactions });
});

// Admin: Get single transaction by ID or reference
app.get('/api/admin/transactions/:id', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  const txnId = req.params.id;
  const transaction = await dbManager.getTransactionByIdAsync(txnId);
  if (!transaction) {
    return res.status(404).json({ error: 'Transaction not found.' });
  }
  res.json({ transaction });
});

// User & Admin: Get Crypto Wallet Deposit Addresses
app.get('/api/crypto-addresses', async (req, res) => {
  try {
    const addresses = await dbManager.getCryptoWalletAddressesAsync();
    res.json({ addresses });
  } catch (err) {
    res.json({ addresses: dbManager.getCryptoWalletAddresses() });
  }
});

// Admin: Update Crypto Wallet Deposit Addresses
app.patch('/api/admin/crypto-addresses', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  try {
    const addresses = await dbManager.updateCryptoWalletAddressesAsync(user, req.body);
    res.json({ addresses });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update addresses.' });
  }
});

// User: Request $2,500 Crypto Activation Deposit (BTC / USDT)
app.post('/api/user/crypto-activation-deposit', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const { cryptoMethod, txHash, proofNote, proofImage } = req.body;
    if (!cryptoMethod || (cryptoMethod !== 'BTC' && cryptoMethod !== 'USDT')) {
      return res.status(400).json({ error: 'Payment method must be BTC or USDT.' });
    }

    const deposit = await dbManager.createCryptoActivationDepositAsync(user, cryptoMethod, txHash, proofNote, proofImage);
    res.status(201).json({ deposit, user: dbManager.findUserById(user.id) });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to submit activation deposit.' });
  }
});

// Admin: Get Pending Crypto Activation Deposits
app.get('/api/admin/crypto-activation-deposits', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }
  const deposits = await dbManager.getCryptoActivationDepositsAsync();
  res.json({ deposits });
});

// Admin: Approve $200 Crypto Activation Deposit & Issue 4-Digit Code
app.post('/api/admin/approve-crypto-activation-deposit', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }

  try {
    const { depositId } = req.body;
    if (!depositId) return res.status(400).json({ error: 'Deposit ID is required.' });

    const result = await dbManager.approveCryptoActivationDepositAsync(user, depositId);
    res.json({ message: 'Deposit approved and 4-Digit Code generated successfully.', ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to approve deposit.' });
  }
});

// Admin: Reject $2,500 Crypto Activation Deposit
app.post('/api/admin/reject-crypto-activation-deposit', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }

  try {
    const { depositId, reason, notes } = req.body;
    if (!depositId) return res.status(400).json({ error: 'Deposit ID is required.' });

    const result = await dbManager.rejectCryptoActivationDepositAsync(user, depositId, reason || notes);
    res.json({ message: 'Deposit rejected.', ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to reject deposit.' });
  }
});

// Admin: Process Account Withdrawal from Any User
app.post('/api/admin/withdraw', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }

  try {
    const { accountNumber, amount, note } = req.body;
    if (!accountNumber || !amount) {
      return res.status(400).json({ error: 'User email or account number, and amount are required.' });
    }

    const result = dbManager.adminWithdraw(user, {
      bankName: 'Silicon Valley Bank Admin Direct',
      routingNumber: '121000358',
      accountNumber,
      accountHolderName: 'Admin Withdrawal',
      amount: Number(amount),
      note
    });

    res.json({ message: 'Withdrawal processed successfully', updatedUser: result.user, transaction: result.transaction });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to process admin withdrawal.' });
  }
});

// Admin: Cancel Transfer / Transaction
app.post('/api/admin/cancel-transaction', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }

  try {
    const { transactionId, reason, transaction } = req.body;
    if (!transactionId) return res.status(400).json({ error: 'Transaction ID is required.' });

    const result = await dbManager.adminCancelTransactionAsync(user, transactionId, reason, transaction);
    res.json({ message: 'Transaction cancelled successfully.', transaction: result.transaction });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to cancel transaction.' });
  }
});

// Admin: Approve Pending Transfer / Transaction (credits recipient with manual sender name)
app.post('/api/admin/approve-transaction', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }

  try {
    const { transactionId, senderName, transaction } = req.body;
    if (!transactionId) return res.status(400).json({ error: 'Transaction ID is required.' });

    const result = await dbManager.approveTransactionAsync(user, transactionId, senderName, transaction);
    res.json({ message: 'Transaction approved and recipient credited successfully.', transaction: result.transaction });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to approve transaction.' });
  }
});

// Admin: Reject Transfer / Transaction (Refunds user)
app.post('/api/admin/reject-transaction', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }

  try {
    const { transactionId, reason, transaction } = req.body;
    if (!transactionId) return res.status(400).json({ error: 'Transaction ID is required.' });

    const result = await dbManager.rejectTransactionAsync(user, transactionId, reason, transaction);
    res.json({ 
      message: result.message || 'Transaction rejected and funds returned to user.', 
      transaction: result.transaction,
      updatedUser: result.user,
      refundLedgerTxn: result.refundLedgerTxn
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to reject transaction.' });
  }
});

// Admin: Regenerate 4-Digit Code for User
app.post('/api/admin/users/:userId/regenerate-code', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }

  try {
    const customCode = req.body?.code;
    const result = await dbManager.regenerateFourDigitCodeAsync(user, req.params.userId, customCode);
    res.json({ message: '4-Digit Code regenerated successfully.', ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to regenerate 4-Digit Code.' });
  }
});

// Admin: Revoke 4-Digit Code for User
app.post('/api/admin/users/:userId/revoke-code', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privilege required.' });
  }

  try {
    const result = await dbManager.revokeFourDigitCodeAsync(user, req.params.userId);
    res.json({ message: '4-Digit Code authorization revoked successfully.', ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to revoke 4-Digit Code.' });
  }
});

// Admin: Change User Role
app.post('/api/admin/users/:userId/role', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }

  try {
    const { role } = req.body;
    const updatedUser = dbManager.updateUserRole(req.params.userId, role, user);
    res.json({ user: updatedUser });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update user role.' });
  }
});

// Admin: Change User Account Status
app.post('/api/admin/users/:userId/status', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }

  try {
    const { status } = req.body;
    const updatedUser = dbManager.updateUserStatus(req.params.userId, status, user);
    res.json({ user: updatedUser });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update user status.' });
  }
});

// Admin: Send Direct Notification to User
app.post('/api/admin/users/:userId/notify', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }

  try {
    const { title, message } = req.body;
    const notification = dbManager.sendAdminNotification(user, req.params.userId, title, message);
    res.json({ notification });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to send notification.' });
  }
});

// Admin: Get Real-Time Notifications & Activity History
app.get('/api/admin/alerts', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 200);
    const alerts = await dbManager.getAdminAlertsAsync(limit);
    res.json({ alerts });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to load admin notifications.' });
  }
});

// Admin: Mark Single Notification as Read
app.post('/api/admin/alerts/:id/read', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }
  try {
    const alert = await dbManager.markAdminAlertReadAsync(req.params.id);
    res.json({ success: true, alert });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to mark notification read.' });
  }
});

// Admin: Mark All Notifications as Read
app.post('/api/admin/alerts/read-all', async (req, res) => {
  const user = await getAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied.' });
  }
  try {
    const alerts = await dbManager.markAllAdminAlertsReadAsync();
    res.json({ success: true, alerts });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to mark notifications read.' });
  }
});

export default app;
