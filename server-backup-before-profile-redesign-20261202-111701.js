require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { connectDB } = require('./config/database');

const app = express();
const PORT = 3000;
const session = require('express-session');
const OdbcSessionStore = require('./config/odbc-session-store-pool');
const sessionStore = new OdbcSessionStore();
// =====================================
// ØªÙ†Ø¸ÛŒÙ…Ø§Øª Ø§ØµÙ„ÛŒ
// =====================================

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(express.static('public'));

// Session Configuration
if (!process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET is missing from .env file');
}

app.use(session({
    name: 'postoffice.sid',
    store: sessionStore,
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 8 * 60 * 60 * 1000
    }
}));
app.set('view engine', 'ejs');
app.set('views', './views');

// =====================================
// Cookie Exercise - Theme Management
// =====================================

app.get('/set-theme/:mode', (req, res) => {
    const mode = String(req.params.mode || '').toLowerCase();

    if (!['light', 'dark'].includes(mode)) {
        return res.status(400).send('Invalid theme. Use light or dark.');
    }

    res.cookie('theme', mode, {
        maxAge: 24 * 60 * 60 * 1000,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/'
    });

    res.send(`
        <!DOCTYPE html>
        <html lang="fa" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>تنظیم قالب</title>
            <style>
                body {
                    font-family: Tahoma, sans-serif;
                    background: #061a35;
                    color: white;
                    min-height: 100vh;
                    display: grid;
                    place-items: center;
                    margin: 0;
                }
                .panel {
                    background: #102d50;
                    padding: 35px;
                    border-radius: 18px;
                    text-align: center;
                    box-shadow: 0 15px 40px #0006;
                }
                a { color: #00d4ff; }
            </style>
        </head>
        <body>
            <div class="panel">
                <h2>قالب ظاهری با موفقیت تنظیم شد</h2>
                <p>قالب انتخاب‌شده: ${mode}</p>
                <p>مدت اعتبار کوکی: یک روز</p>
                <a href="/get-theme">مشاهده قالب ذخیره‌شده</a>
            </div>
        </body>
        </html>
    `);
});

app.get('/get-theme', (req, res) => {
    const theme = req.cookies?.theme;

    if (theme !== 'light' && theme !== 'dark') {
        return res.send('No theme has been selected.');
    }

    res.send(`Selected theme: ${theme}`);
});

app.get('/delete-theme', (req, res) => {
    res.clearCookie('theme', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/'
    });

    res.send('Theme cookie deleted successfully!');
});

// =====================================
// ØªØ¨Ø¯ÛŒÙ„ Ù…ØªÙ† Ø¨Ù‡ Unicode Ø¨Ø±Ø§ÛŒ SQL Server
// =====================================

function sqlUnicode(value) {
    const safeValue = String(value ?? '').replace(/'/g, "''");
    return `N'${safeValue}'`;
}

// =====================================
// Authentication - Login and Logout
// =====================================

// Login Page
app.get('/login', (req, res) => {
    if (req.session.user) {
        const destination = req.session.user.role === 'admin'
            ? '/admin/manager'
            : '/admin';

        return res.redirect(destination);
    }

    res.render('login', { error: null });
});

// Login Handler
app.post('/login', async (req, res) => {
    const username = String(req.body.username || '').trim().slice(0, 50);
    const password = String(req.body.password || '');

    if (!username || !password) {
        return res.status(400).render('login', {
            error: 'Ù†Ø§Ù… Ú©Ø§Ø±Ø¨Ø±ÛŒ Ùˆ Ø±Ù…Ø² Ø¹Ø¨ÙˆØ± Ø±Ø§ ÙˆØ§Ø±Ø¯ Ú©Ù†ÛŒØ¯.'
        });
    }

    let connection;
    let authenticatedUser = null;

    try {
        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                UserID,
                Username,
                PasswordHash,
                FullName,
                Role,
                IsActive
            FROM Users
            WHERE Username = ?
        `, [username]);

        if (result.length > 0) {
            const user = result[0];

            const isActive =
                user.IsActive === true ||
                Number(user.IsActive) === 1;

            if (
                isActive &&
                await bcrypt.compare(password, user.PasswordHash)
            ) {
                authenticatedUser = {
                    id: user.UserID,
                    username: user.Username,
                    fullName: user.FullName,
                    role: user.Role
                };
            }
        }

    } catch (error) {
        console.error('Login Error:', error);

        return res.status(500).render('login', {
            error: 'Ø®Ø·Ø§ Ø¯Ø± Ø§Ø±ØªØ¨Ø§Ø· Ø¨Ø§ Ø³Ø§Ù…Ø§Ù†Ù‡. Ø¯ÙˆØ¨Ø§Ø±Ù‡ ØªÙ„Ø§Ø´ Ú©Ù†ÛŒØ¯.'
        });

    } finally {
        if (connection) {
            await connection.close();
        }
    }

    if (!authenticatedUser) {
        return res.status(401).render('login', {
            error: 'Ù†Ø§Ù… Ú©Ø§Ø±Ø¨Ø±ÛŒ ÛŒØ§ Ø±Ù…Ø² Ø¹Ø¨ÙˆØ± Ø§Ø´ØªØ¨Ø§Ù‡ Ø§Ø³Øª.'
        });
    }

    const returnTo = req.session.returnTo;

    req.session.regenerate((error) => {
        if (error) {
            console.error('Session Regenerate Error:', error);
            return res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø§ÛŒØ¬Ø§Ø¯ Ù†Ø´Ø³Øª Ú©Ø§Ø±Ø¨Ø±ÛŒ.');
        }

        req.session.user = authenticatedUser;

        req.session.save((error) => {
            if (error) {
                console.error('Session Save Error:', error);
                return res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø°Ø®ÛŒØ±Ù‡ Ù†Ø´Ø³Øª Ú©Ø§Ø±Ø¨Ø±ÛŒ.');
            }

            const defaultDestination =
                authenticatedUser.role === 'admin'
                    ? '/admin/manager'
                    : '/admin';

            const destination =
                typeof returnTo === 'string' &&
                returnTo.startsWith('/admin') &&
                !returnTo.startsWith('//')
                    ? returnTo
                    : defaultDestination;

            res.redirect(destination);
        });
    });
});

// Logout Handler
app.post('/logout', (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error('Logout Error:', error);
            return res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø®Ø±ÙˆØ¬ Ø§Ø² Ø³Ø§Ù…Ø§Ù†Ù‡.');
        }

        res.clearCookie('postoffice.sid');
        res.redirect('/login');
    });
});

// =====================================
// Authentication Middleware
// =====================================

function requireLogin(req, res, next) {

    // Prevent private admin pages from being cached
    res.set({
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        'Pragma': 'no-cache',
        'Expires': '0'
    });

    if (!req.session.user) {
        req.session.returnTo = req.originalUrl;
        return res.redirect('/login');
    }

    next();
}


// =====================================
// Class Exercise - Profile and checkLogin
// =====================================

function checkLogin(req, res, next) {

    res.set({
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        'Pragma': 'no-cache',
        'Expires': '0'
    });

    if (!req.session || !req.session.user) {
        return res.redirect('/login');
    }

    next();
}

// =====================================
// Premium Post Pro User Profile
// =====================================

app.get('/profile', checkLogin, (req, res) => {

    const user = req.session.user;

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, character => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[character]);
    }

    const fullName = escapeHtml(user.fullName || user.username);
    const username = escapeHtml(user.username);
    const userId = escapeHtml(user.id ?? '—');

    const roleNames = {
        admin: 'مدیر سیستم',
        employee: 'کارمند اداره پست'
    };

    const role = escapeHtml(
        roleNames[user.role] || user.role || 'کاربر'
    );

    const avatarInitial = escapeHtml(
        String(user.fullName || user.username || 'P').trim().slice(0, 1)
    );

    const dashboardPath = user.role === 'admin'
        ? '/admin/manager'
        : '/admin';

    res.send(`
        <!DOCTYPE html>
        <html lang="fa" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="theme-color" content="#061529">
            <title>پروفایل من | Post Pro</title>

            <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">

            <style>
                :root {
                    --navy: #061529;
                    --navy-light: #0b2340;
                    --blue: #1479ed;
                    --cyan: #00d4ff;
                    --gold: #ffcc00;
                    --white: #f5f9ff;
                    --muted: #8da7c2;
                    --glass: rgba(15, 39, 68, .72);
                    --border: rgba(255,255,255,.10);
                }

                * {
                    box-sizing: border-box;
                }

                body {
                    margin: 0;
                    min-height: 100vh;
                    overflow-x: hidden;
                    font-family: 'Vazirmatn', Tahoma, sans-serif;
                    color: var(--white);
                    background:
                        radial-gradient(ellipse at 15% 15%, rgba(0,212,255,.13), transparent 35%),
                        radial-gradient(ellipse at 85% 80%, rgba(20,121,237,.18), transparent 40%),
                        linear-gradient(135deg, #04101f, #071d36 55%, #061529);
                }

                a {
                    color: inherit;
                }

                .ambient {
                    position: fixed;
                    width: 340px;
                    height: 340px;
                    border-radius: 50%;
                    filter: blur(100px);
                    pointer-events: none;
                    opacity: .18;
                    animation: float 9s ease-in-out infinite alternate;
                }

                .ambient-one {
                    background: #00d4ff;
                    top: -130px;
                    right: -100px;
                }

                .ambient-two {
                    background: #176bff;
                    bottom: -150px;
                    left: -100px;
                    animation-delay: -4s;
                }

                @keyframes float {
                    from { transform: translate3d(0,0,0) scale(1); }
                    to { transform: translate3d(35px,25px,0) scale(1.18); }
                }

                .page {
                    position: relative;
                    z-index: 1;
                    width: min(1100px, calc(100% - 36px));
                    margin: auto;
                    padding: 28px 0 45px;
                }

                .topbar {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 35px;
                }

                .brand {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    text-decoration: none;
                }

                .brand-icon {
                    width: 47px;
                    height: 47px;
                    display: grid;
                    place-items: center;
                    border-radius: 15px;
                    color: #061529;
                    font-size: 23px;
                    font-weight: 900;
                    background: linear-gradient(135deg, #00d4ff, #1681ff);
                    box-shadow: 0 8px 25px rgba(0,212,255,.25);
                }

                .brand-name {
                    font-size: 17px;
                    font-weight: 900;
                    letter-spacing: 1px;
                }

                .brand-name small {
                    display: block;
                    color: var(--muted);
                    font-size: 10px;
                    font-weight: 400;
                    letter-spacing: 0;
                }

                .security-badge {
                    display: flex;
                    align-items: center;
                    gap: 9px;
                    padding: 10px 16px;
                    border: 1px solid rgba(32,201,151,.22);
                    border-radius: 30px;
                    background: rgba(32,201,151,.08);
                    color: #65e8b7;
                    font-size: 12px;
                }

                .online-dot {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    background: #20c997;
                    box-shadow: 0 0 12px #20c997;
                }

                .page-heading {
                    margin-bottom: 22px;
                }

                .page-heading span {
                    color: var(--cyan);
                    font-size: 11px;
                    font-weight: 800;
                    letter-spacing: 2px;
                }

                .page-heading h1 {
                    margin: 8px 0;
                    font-size: clamp(25px, 4vw, 36px);
                    font-weight: 900;
                }

                .page-heading p {
                    margin: 0;
                    color: var(--muted);
                    font-size: 13px;
                }

                .profile-card {
                    position: relative;
                    overflow: hidden;
                    border: 1px solid rgba(255,255,255,.12);
                    border-radius: 28px;
                    background: var(--glass);
                    box-shadow: 0 30px 90px rgba(0,0,0,.35),
                                inset 0 1px 0 rgba(255,255,255,.08);
                    backdrop-filter: blur(24px);
                }

                .cover {
                    position: relative;
                    min-height: 205px;
                    overflow: hidden;
                    background:
                        radial-gradient(circle at 75% 30%, rgba(0,212,255,.30), transparent 32%),
                        linear-gradient(115deg, #0a2850, #07518a 55%, #07304e);
                }

                .cover::before,
                .cover::after {
                    content: "";
                    position: absolute;
                    border: 1px solid rgba(255,255,255,.10);
                    border-radius: 50%;
                }

                .cover::before {
                    width: 330px;
                    height: 330px;
                    top: -190px;
                    left: 7%;
                    box-shadow: 0 0 0 35px rgba(255,255,255,.025),
                                0 0 0 70px rgba(255,255,255,.02);
                }

                .cover::after {
                    width: 220px;
                    height: 220px;
                    bottom: -160px;
                    right: 17%;
                    box-shadow: 0 0 0 30px rgba(255,255,255,.025);
                }

                .cover-label {
                    position: absolute;
                    top: 25px;
                    right: 28px;
                    color: rgba(255,255,255,.70);
                    font-size: 11px;
                    font-weight: 700;
                    letter-spacing: 2px;
                }

                .identity {
                    position: relative;
                    display: flex;
                    align-items: flex-end;
                    gap: 22px;
                    margin: -76px 40px 0;
                }

                .avatar-frame {
                    position: relative;
                    flex: 0 0 auto;
                    width: 145px;
                    height: 145px;
                    display: grid;
                    place-items: center;
                    border: 6px solid #102b49;
                    border-radius: 35px;
                    background: linear-gradient(145deg, #00d4ff, #1479ed 65%, #1744b5);
                    box-shadow: 0 15px 40px rgba(0,0,0,.35),
                                0 0 35px rgba(0,212,255,.18);
                    transform: rotate(-3deg);
                }

                .avatar-letter {
                    font-size: 66px;
                    font-weight: 900;
                    color: white;
                    text-shadow: 0 5px 20px rgba(0,0,0,.25);
                }

                .identity-info {
                    padding-bottom: 12px;
                    min-width: 0;
                }

                .identity-info h2 {
                    margin: 0 0 5px;
                    font-size: clamp(21px, 3vw, 30px);
                    font-weight: 900;
                    overflow-wrap: anywhere;
                }

                .identity-info p {
                    margin: 0;
                    color: var(--muted);
                    font-size: 13px;
                }

                .role-chip {
                    display: inline-flex;
                    align-items: center;
                    gap: 7px;
                    margin-top: 12px;
                    padding: 7px 13px;
                    border: 1px solid rgba(255,204,0,.22);
                    border-radius: 30px;
                    color: #ffdc61;
                    background: rgba(255,204,0,.08);
                    font-size: 11px;
                    font-weight: 700;
                }

                .profile-content {
                    padding: 35px 40px 38px;
                }

                .section-heading {
                    display: flex;
                    align-items: center;
                    gap: 11px;
                    margin: 0 0 19px;
                    font-size: 15px;
                    font-weight: 800;
                }

                .section-heading::before {
                    content: "";
                    width: 4px;
                    height: 22px;
                    border-radius: 8px;
                    background: linear-gradient(#00d4ff, #1479ed);
                    box-shadow: 0 0 13px rgba(0,212,255,.45);
                }

                .details-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 14px;
                }

                .detail {
                    display: flex;
                    align-items: center;
                    gap: 13px;
                    min-width: 0;
                    padding: 18px;
                    border: 1px solid var(--border);
                    border-radius: 17px;
                    background: rgba(255,255,255,.035);
                    transition: .25s ease;
                }

                .detail:hover {
                    transform: translateY(-3px);
                    border-color: rgba(0,212,255,.30);
                    background: rgba(0,212,255,.055);
                }

                .detail-icon {
                    flex: 0 0 44px;
                    width: 44px;
                    height: 44px;
                    display: grid;
                    place-items: center;
                    border-radius: 13px;
                    background: rgba(0,212,255,.10);
                    font-size: 20px;
                }

                .detail-text {
                    min-width: 0;
                }

                .detail-text small {
                    display: block;
                    margin-bottom: 5px;
                    color: var(--muted);
                    font-size: 11px;
                }

                .detail-text strong {
                    display: block;
                    overflow-wrap: anywhere;
                    font-size: 14px;
                    font-weight: 700;
                }

                .account-status {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 15px;
                    margin-top: 22px;
                    padding: 16px 19px;
                    border: 1px solid rgba(32,201,151,.18);
                    border-radius: 15px;
                    background: rgba(32,201,151,.055);
                }

                .account-status span {
                    color: var(--muted);
                    font-size: 12px;
                }

                .active-status {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    color: #65e8b7;
                    font-size: 12px;
                    font-weight: 800;
                }

                .actions {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 13px;
                    margin-top: 27px;
                }

                .action {
                    flex: 1 1 200px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 10px;
                    min-height: 53px;
                    padding: 13px 20px;
                    border: 1px solid transparent;
                    border-radius: 14px;
                    text-decoration: none;
                    font-family: inherit;
                    font-size: 13px;
                    font-weight: 800;
                    cursor: pointer;
                    transition: .25s ease;
                }

                .action:hover {
                    transform: translateY(-3px);
                }

                .action-primary {
                    color: #04182d;
                    background: linear-gradient(110deg, #ffcc00, #ffe786);
                    box-shadow: 0 9px 25px rgba(255,204,0,.13);
                }

                .action-secondary {
                    color: white;
                    border-color: rgba(255,255,255,.14);
                    background: rgba(255,255,255,.055);
                }

                .action-secondary:hover {
                    border-color: rgba(0,212,255,.35);
                    background: rgba(0,212,255,.09);
                }

                .action-danger {
                    flex: 0 0 170px;
                    color: #ff8995;
                    border-color: rgba(255,100,124,.20);
                    background: rgba(255,100,124,.07);
                }

                .action-danger:hover {
                    background: rgba(255,100,124,.15);
                }

                .footer {
                    margin-top: 24px;
                    color: #6f89a5;
                    text-align: center;
                    font-size: 11px;
                }

                @media (max-width: 650px) {
                    .page {
                        width: min(100% - 22px, 520px);
                        padding-top: 17px;
                    }

                    .topbar {
                        margin-bottom: 25px;
                    }

                    .security-badge {
                        padding: 8px 10px;
                        font-size: 10px;
                    }

                    .cover {
                        min-height: 165px;
                    }

                    .identity {
                        align-items: center;
                        flex-direction: column;
                        gap: 12px;
                        margin: -67px 18px 0;
                        text-align: center;
                    }

                    .avatar-frame {
                        width: 125px;
                        height: 125px;
                    }

                    .avatar-letter {
                        font-size: 55px;
                    }

                    .identity-info {
                        padding-bottom: 0;
                    }

                    .profile-content {
                        padding: 28px 18px;
                    }

                    .details-grid {
                        grid-template-columns: 1fr;
                    }

                    .action-danger {
                        flex: 1 1 100%;
                    }
                }

                @media (prefers-reduced-motion: reduce) {
                    *, *::before, *::after {
                        animation-duration: .01ms !important;
                        transition-duration: .01ms !important;
                    }
                }
            </style>
        </head>

        <body>
            <div class="ambient ambient-one"></div>
            <div class="ambient ambient-two"></div>

            <div class="page">

                <header class="topbar">
                    <a class="brand" href="${dashboardPath}">
                        <span class="brand-icon">P</span>
                        <span class="brand-name">
                            POST PRO
                            <small>سامانه هوشمند مدیریت پست</small>
                        </span>
                    </a>

                    <div class="security-badge">
                        <span class="online-dot"></span>
                        نشست کاربری فعال
                    </div>
                </header>

                <section class="page-heading">
                    <span>PERSONAL ACCOUNT</span>
                    <h1>پروفایل کاربری من</h1>
                    <p>اطلاعات حساب و مشخصات کاربری شما در سامانه پست پرو</p>
                </section>

                <main class="profile-card">

                    <div class="cover">
                        <div class="cover-label">POST PRO · USER CENTER</div>
                    </div>

                    <section class="identity">
                        <div class="avatar-frame">
                            <span class="avatar-letter">${avatarInitial}</span>
                        </div>

                        <div class="identity-info">
                            <h2>${fullName}</h2>
                            <p>خوش آمدید؛ به مرکز اطلاعات حساب کاربری خود خوش آمدید.</p>
                            <span class="role-chip">✦ ${role}</span>
                        </div>
                    </section>

                    <section class="profile-content">

                        <h3 class="section-heading">اطلاعات حساب کاربری</h3>

                        <div class="details-grid">

                            <div class="detail">
                                <div class="detail-icon">👤</div>
                                <div class="detail-text">
                                    <small>نام و نام خانوادگی</small>
                                    <strong>${fullName}</strong>
                                </div>
                            </div>

                            <div class="detail">
                                <div class="detail-icon">🔑</div>
                                <div class="detail-text">
                                    <small>نام کاربری</small>
                                    <strong>${username}</strong>
                                </div>
                            </div>

                            <div class="detail">
                                <div class="detail-icon">🛡️</div>
                                <div class="detail-text">
                                    <small>سطح دسترسی</small>
                                    <strong>${role}</strong>
                                </div>
                            </div>

                            <div class="detail">
                                <div class="detail-icon">🆔</div>
                                <div class="detail-text">
                                    <small>شناسه کاربری</small>
                                    <strong>${userId}</strong>
                                </div>
                            </div>

                        </div>

                        <div class="account-status">
                            <span>وضعیت حساب کاربری</span>
                            <strong class="active-status">
                                <span class="online-dot"></span>
                                فعال و واردشده
                            </strong>
                        </div>

                        <div class="actions">

                            <a class="action action-primary" href="${dashboardPath}">
                                <span>⌂</span>
                                بازگشت به پنل مدیریت
                            </a>

                            <a class="action action-secondary" href="/">
                                <span>⌘</span>
                                صفحه اصلی سامانه
                            </a>

                            <form action="/logout" method="POST" style="display:contents;">
                                <button class="action action-danger" type="submit">
                                    <span>⇥</span>
                                    خروج از حساب
                                </button>
                            </form>

                        </div>

                    </section>
                </main>

                <footer class="footer">
                    POST PRO · سامانه مدیریت هوشمند اداره پست
                </footer>

            </div>
        </body>
        </html>
    `);
});

function requireAdmin(req, res, next) {
    if (!req.session.user) {
        return res.redirect('/login');
    }

    if (req.session.user.role !== 'admin') {
        return res.status(403).send('Ø´Ù…Ø§ Ø§Ø¬Ø§Ø²Ù‡ Ø¯Ø³ØªØ±Ø³ÛŒ Ø¨Ù‡ Ø§ÛŒÙ† Ø¨Ø®Ø´ Ø±Ø§ Ù†Ø¯Ø§Ø±ÛŒØ¯.');
    }

    next();
}

async function requireEmployeePermissions(req, res, next) {
    try {
        // Ù…Ø¯ÛŒØ± Ø¯Ø³ØªØ±Ø³ÛŒ Ú©Ø§Ù…Ù„ Ø¯Ø§Ø±Ø¯
        if (req.session.user.role === 'admin') {
            return next();
        }

        const path = req.path;
        const method = req.method;

        // Ù…Ø³ÛŒØ±Ù‡Ø§ÛŒ Ù…Ø¯ÛŒØ±ÛŒØª Ú©Ø§Ø±Ø¨Ø±Ø§Ù† Ùˆ ØªÙ†Ø¸ÛŒÙ…Ø§Øª ÙÙ‚Ø· Ù…Ø®ØµÙˆØµ Ù…Ø¯ÛŒØ± Ù‡Ø³ØªÙ†Ø¯
        if (
            path.startsWith('/users') ||
            path.startsWith('/permissions') ||
            path.startsWith('/manager')
        ) {
            return res.status(403).send('Access denied.');
        }

        // ØªØ¹ÛŒÛŒÙ† Ù…Ø¬ÙˆØ² Ù…ÙˆØ±Ø¯Ù†ÛŒØ§Ø² Ø¨Ø±Ø§ÛŒ Ù‡Ø± Ù…Ø³ÛŒØ±
        let permission = null;

        if (path === '/' || path === '/shipments') {
            permission = 'CanViewShipments';
        } else if (/^\/shipments\/new\/?$/.test(path)) {
            permission = 'CanCreateShipments';
        } else if (/^\/shipments\/\d+\/edit\/?$/.test(path)) {
            permission = 'CanEditShipments';
        } else if (/^\/shipments\/\d+\/delete\/?$/.test(path)) {
            permission = 'CanDeleteShipments';
        } else if (/^\/shipments\/\d+\/status\/?$/.test(path)) {
            permission = 'CanEditShipments';
        } else if (path.startsWith('/customers')) {
            permission = 'CanManageCustomers';
        } else if (path.startsWith('/branches')) {
            permission = 'CanManageBranches';
        } else if (path.startsWith('/services')) {
            permission = 'CanManageServices';
        } else if (path.startsWith('/reports')) {
            permission = 'CanViewReports';
        }

        // Ù…Ø³ÛŒØ± Ù†Ø§Ø´Ù†Ø§Ø®ØªÙ‡ Ø¨Ù‡ ØµÙˆØ±Øª Ù¾ÛŒØ´â€ŒÙØ±Ø¶ Ù…Ù…Ù†ÙˆØ¹ Ø§Ø³Øª
        if (!permission) {
            return res.status(403).send('Access denied.');
        }

        let db;

        try {
            db = await connectDB();

            const result = await db.query(`
                SELECT ${permission} AS Allowed
                FROM UserPermissions
                WHERE UserID = ?
            `, [req.session.user.id]);

            if (!result.length || Number(result[0].Allowed) !== 1) {
                return res.status(403).send('Access denied.');
            }

            return next();
        } finally {
            if (db) await db.close();
        }
    } catch (error) {
        console.error('Permission Check Error:', error.message);
        return res.status(500).send('Permission check failed.');
    }
}

// Protect Admin Panel
app.use('/admin', requireLogin);

// Admin-only sections
app.use('/admin/users', requireAdmin);
app.use('/admin/permissions', requireAdmin);
app.use('/admin/manager', requireAdmin);

// Control Employee Permissions
app.use('/admin', requireEmployeePermissions);
// =====================================
// ØµÙØ­Ù‡ Ø§ØµÙ„ÛŒ
// =====================================

app.get('/', (req, res) => {
    res.render('home');
});

// =====================================
// ÙÙ‡Ø±Ø³Øª Ù…Ø±Ø³ÙˆÙ„Ø§Øª
// =====================================

app.get('/shipments', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                ShipmentID,
                TrackingCode,
                Status,
                Weight,
                ShippingCost,
                OriginAddress,
                DestinationAddress,
                CreatedAt
            FROM Shipments
            ORDER BY ShipmentID DESC
        `);

        res.json(result);

    } catch (error) {
        console.error('Shipments Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ù…Ø±Ø³ÙˆÙ„Ø§Øª');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// MANAGER CONTROL CENTER
// =====================================

app.get('/admin/manager', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const shipmentCount = await connection.query(`
            SELECT COUNT(*) AS Total
            FROM Shipments
        `);

        const customerCount = await connection.query(`
            SELECT COUNT(*) AS Total
            FROM Customers
        `);

        const branchCount = await connection.query(`
            SELECT COUNT(*) AS Total
            FROM Branches
        `);

        const userCount = await connection.query(`
            SELECT COUNT(*) AS Total
            FROM Users
        `);

        const shipmentStatuses = await connection.query(`
            SELECT
                Status,
                COUNT(*) AS Total
            FROM Shipments
            GROUP BY Status
            ORDER BY Status
        `);

        const stats = {
            totalShipments: Number(shipmentCount[0]?.Total || 0),
            totalCustomers: Number(customerCount[0]?.Total || 0),
            totalBranches: Number(branchCount[0]?.Total || 0),
            totalUsers: Number(userCount[0]?.Total || 0),
            shipmentStatuses: shipmentStatuses
        };

        res.render('manager-dashboard', {
            stats,
            currentUser: req.session.user
        });

    } catch (error) {
        console.error('Manager Dashboard Error:', error);
        res.status(500).send('Manager Dashboard Error');

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});
// =====================================
// Ù¾Ù†Ù„ Ù…Ø¯ÛŒØ±ÛŒØª
// =====================================

app.get('/admin', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const search = String(req.query.search || '')
            .trim()
            .slice(0, 200);

        const searchValue = sqlUnicode(search);
        const searchPattern = sqlUnicode(`%${search}%`);

        const result = await connection.query(`
            SELECT
                S.ShipmentID,
                S.TrackingCode,
                S.Status,
                S.Weight,
                S.ShippingCost,
                Sender.FullName AS SenderName,
                Receiver.FullName AS ReceiverName

            FROM Shipments AS S

            LEFT JOIN Customers AS Sender
                ON S.SenderID = Sender.CustomerID

            LEFT JOIN Customers AS Receiver
                ON S.ReceiverID = Receiver.CustomerID

            WHERE
                ${searchValue} = N''
                OR S.TrackingCode LIKE ${searchPattern}
                OR Sender.FullName LIKE ${searchPattern}
                OR Receiver.FullName LIKE ${searchPattern}

            ORDER BY S.ShipmentID DESC
        `);

       const permissionNames = [
            'CanViewShipments',
            'CanCreateShipments',
            'CanEditShipments',
            'CanDeleteShipments',
            'CanManageCustomers',
            'CanManageBranches',
            'CanManageServices',
            'CanViewReports'
        ];

        let menuPermissions = {};

        if (req.session.user.role === 'admin') {
            permissionNames.forEach(name => {
                menuPermissions[name] = true;
            });
        } else {
            const permissionResult = await connection.query(`
                SELECT
                    CanViewShipments,
                    CanCreateShipments,
                    CanEditShipments,
                    CanDeleteShipments,
                    CanManageCustomers,
                    CanManageBranches,
                    CanManageServices,
                    CanViewReports
                FROM UserPermissions
                WHERE UserID = ?
            `, [req.session.user.id]);

            const employeePermissions = permissionResult[0] || {};

            permissionNames.forEach(name => {
                menuPermissions[name] =
                    Number(employeePermissions[name]) === 1;
            });
        }

        res.render('admin', {
            shipments: result,
            search,
            currentUser: req.session.user,
            menuPermissions
        });
    } catch (error) {
        console.error('Admin Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ø§Ø·Ù„Ø§Ø¹Ø§Øª Ù¾Ù†Ù„ Ù…Ø¯ÛŒØ±ÛŒØª');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… Ø«Ø¨Øª Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø¬Ø¯ÛŒØ¯
// =====================================

app.get('/admin/shipments/new', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const customers = await connection.query(`
            SELECT CustomerID, FullName, Phone
            FROM Customers
            ORDER BY FullName
        `);

        const services = await connection.query(`
            SELECT ServiceID, ServiceName, BasePrice
            FROM Services
            WHERE IsActive = 1
            ORDER BY ServiceName
        `);

        const branches = await connection.query(`
            SELECT BranchID, BranchName, City
            FROM Branches
            ORDER BY BranchName
        `);

        res.render('new-shipment', {
            customers,
            services,
            branches
        });

    } catch (error) {
        console.error('New Shipment Page Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙØ±Ù… Ø«Ø¨Øª Ù…Ø±Ø³ÙˆÙ„Ù‡');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// Ø«Ø¨Øª Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø¬Ø¯ÛŒØ¯
// =====================================

app.post('/admin/shipments/new', async (req, res) => {
    let connection;

    try {
        const {
            senderID,
            receiverID,
            branchID,
            serviceID,
            weight,
            shippingCost,
            originAddress,
            destinationAddress
        } = req.body;

        const sender = Number(senderID);
        const receiver = Number(receiverID);
        const branch = Number(branchID);
        const service = Number(serviceID);
        const shipmentWeight = Number(weight);
        const cost = Number(shippingCost);

        if (
            !Number.isInteger(sender) || sender <= 0 ||
            !Number.isInteger(receiver) || receiver <= 0 ||
            !Number.isInteger(branch) || branch <= 0 ||
            !Number.isInteger(service) || service <= 0 ||
            !Number.isFinite(shipmentWeight) || shipmentWeight <= 0 ||
            !Number.isFinite(cost) || cost < 0 ||
            typeof originAddress !== 'string' ||
            !originAddress.trim() ||
            typeof destinationAddress !== 'string' ||
            !destinationAddress.trim()
        ) {
            return res.status(400).send('Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆØ§Ø±Ø¯Ø´Ø¯Ù‡ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³ØªÙ†Ø¯.');
        }

        const origin = originAddress.trim();
        const destination = destinationAddress.trim();

        if (origin.length > 500 || destination.length > 500) {
            return res.status(400).send('Ø¢Ø¯Ø±Ø³ ÙˆØ§Ø±Ø¯Ø´Ø¯Ù‡ Ø¨ÛŒØ´ Ø§Ø² Ø­Ø¯ Ø·ÙˆÙ„Ø§Ù†ÛŒ Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const validation = await connection.query(`
            SELECT
                (SELECT COUNT(*) FROM Customers
                 WHERE CustomerID = ?) AS SenderExists,

                (SELECT COUNT(*) FROM Customers
                 WHERE CustomerID = ?) AS ReceiverExists,

                (SELECT COUNT(*) FROM Branches
                 WHERE BranchID = ?) AS BranchExists,

                (SELECT COUNT(*) FROM Services
                 WHERE ServiceID = ? AND IsActive = 1) AS ServiceExists
        `, [sender, receiver, branch, service]);

        const valid = validation[0];

        if (
            !valid ||
            Number(valid.SenderExists) === 0 ||
            Number(valid.ReceiverExists) === 0 ||
            Number(valid.BranchExists) === 0 ||
            Number(valid.ServiceExists) === 0
        ) {
            return res.status(400).send(
                'Ù…Ø´ØªØ±ÛŒØŒ Ø´Ø¹Ø¨Ù‡ ÛŒØ§ Ø³Ø±ÙˆÛŒØ³ Ø§Ù†ØªØ®Ø§Ø¨â€ŒØ´Ø¯Ù‡ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.'
            );
        }

        let trackingCode;
        let duplicate;

        do {
            trackingCode =
                'POST' + crypto.randomBytes(5).toString('hex').toUpperCase();

            duplicate = await connection.query(
                'SELECT ShipmentID FROM Shipments WHERE TrackingCode = ?',
                [trackingCode]
            );

        } while (duplicate.length > 0);

        const status = 'Ø«Ø¨Øª Ø§ÙˆÙ„ÛŒÙ‡';
        const description = 'Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø¨Ø§ Ù…ÙˆÙÙ‚ÛŒØª Ø¯Ø± Ø³Ø§Ù…Ø§Ù†Ù‡ Ø«Ø¨Øª Ø´Ø¯.';

        await connection.query('BEGIN TRANSACTION');

        try {
            await connection.query(`
                INSERT INTO Shipments
                (
                    TrackingCode,
                    SenderID,
                    ReceiverID,
                    BranchID,
                    ServiceID,
                    Weight,
                    ShippingCost,
                    Status,
                    OriginAddress,
                    DestinationAddress,
                    CreatedAt
                )
                VALUES
                (
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ${sqlUnicode(status)},
                    ${sqlUnicode(origin)},
                    ${sqlUnicode(destination)},
                    SYSDATETIME()
                )
            `, [
                trackingCode,
                sender,
                receiver,
                branch,
                service,
                shipmentWeight,
                cost
            ]);

            const inserted = await connection.query(
                `SELECT ShipmentID
                 FROM Shipments
                 WHERE TrackingCode = ?`,
                [trackingCode]
            );

            if (inserted.length === 0) {
                throw new Error('Ø´Ù†Ø§Ø³Ù‡ Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø«Ø¨Øªâ€ŒØ´Ø¯Ù‡ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
            }

            const shipmentID = inserted[0].ShipmentID;

            await connection.query(`
                INSERT INTO ShipmentHistory
                (
                    ShipmentID,
                    Status,
                    Description,
                    EventDate
                )
                VALUES
                (
                    ?,
                    ${sqlUnicode(status)},
                    ${sqlUnicode(description)},
                    SYSDATETIME()
                )
            `, [shipmentID]);

            await connection.query('COMMIT TRANSACTION');

        } catch (error) {
            await connection.query('ROLLBACK TRANSACTION');
            throw error;
        }

        console.log('New Shipment Registered:', trackingCode);

        res.redirect(
            '/tracking?code=' + encodeURIComponent(trackingCode)
        );

    } catch (error) {
        console.error('Register Shipment Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø«Ø¨Øª Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø¬Ø¯ÛŒØ¯: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// ØªØºÛŒÛŒØ± ÙˆØ¶Ø¹ÛŒØª Ù…Ø±Ø³ÙˆÙ„Ù‡
// =====================================

app.post('/admin/shipments/:id/status', async (req, res) => {
    let connection;

    try {
        const shipmentID = Number(req.params.id);
        const newStatus = req.body.status;

        const allowedStatuses = [
            'Ø«Ø¨Øª Ø§ÙˆÙ„ÛŒÙ‡',
            'Ø¯Ø±ÛŒØ§ÙØª Ø§Ø² ÙØ±Ø³ØªÙ†Ø¯Ù‡',
            'ÙˆØ±ÙˆØ¯ Ø¨Ù‡ Ù…Ø±Ú©Ø² ØªØ¬Ø²ÛŒÙ‡',
            'Ø§Ø±Ø³Ø§Ù„ Ø¨Ù‡ Ù…Ù‚ØµØ¯',
            'ØªØ­ÙˆÛŒÙ„ Ø¨Ù‡ Ù…Ø£Ù…ÙˆØ± ØªÙˆØ²ÛŒØ¹',
            'ØªØ­ÙˆÛŒÙ„ Ø´Ø¯Ù‡'
        ];

        if (
            !Number.isInteger(shipmentID) ||
            shipmentID <= 0 ||
            !allowedStatuses.includes(newStatus)
        ) {
            return res.status(400).send(
                'Ø§Ø·Ù„Ø§Ø¹Ø§Øª ØªØºÛŒÛŒØ± ÙˆØ¶Ø¹ÛŒØª Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.'
            );
        }

        connection = await connectDB();

        const shipmentResult = await connection.query(`
            SELECT ShipmentID, Status
            FROM Shipments
            WHERE ShipmentID = ?
        `, [shipmentID]);

        if (shipmentResult.length === 0) {
            return res.status(404).send('Ù…Ø±Ø³ÙˆÙ„Ù‡ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        const oldStatus = shipmentResult[0].Status;

        if (oldStatus === newStatus) {
            return res.redirect('/admin');
        }

        const description =
            `ÙˆØ¶Ø¹ÛŒØª Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø§Ø² Â«${oldStatus}Â» Ø¨Ù‡ Â«${newStatus}Â» ØªØºÛŒÛŒØ± Ú©Ø±Ø¯.`;

        await connection.query('BEGIN TRANSACTION');

        try {
            await connection.query(`
                UPDATE Shipments
                SET Status = ${sqlUnicode(newStatus)}
                WHERE ShipmentID = ?
            `, [shipmentID]);

            await connection.query(`
                INSERT INTO ShipmentHistory
                (
                    ShipmentID,
                    Status,
                    Description,
                    EventDate
                )
                VALUES
                (
                    ?,
                    ${sqlUnicode(newStatus)},
                    ${sqlUnicode(description)},
                    SYSDATETIME()
                )
            `, [shipmentID]);

            await connection.query('COMMIT TRANSACTION');

        } catch (error) {
            await connection.query('ROLLBACK TRANSACTION');
            throw error;
        }

        console.log(
            `Shipment ${shipmentID} status changed to: ${newStatus}`
        );

        res.redirect('/admin');

    } catch (error) {
        console.error('Update Shipment Status Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± ØªØºÛŒÛŒØ± ÙˆØ¶Ø¹ÛŒØª Ù…Ø±Ø³ÙˆÙ„Ù‡.');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… ÙˆÛŒØ±Ø§ÛŒØ´ Ù…Ø±Ø³ÙˆÙ„Ù‡
// =====================================

app.get('/admin/shipments/:id/edit', async (req, res) => {
    let connection;

    try {
        const shipmentID = Number(req.params.id);

        if (!Number.isInteger(shipmentID) || shipmentID <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ù…Ø±Ø³ÙˆÙ„Ù‡ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.');
        }

        connection = await connectDB();

        const shipmentResult = await connection.query(`
            SELECT *
            FROM Shipments
            WHERE ShipmentID = ?
        `, [shipmentID]);

        if (shipmentResult.length === 0) {
            return res.status(404).send('Ù…Ø±Ø³ÙˆÙ„Ù‡ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        const customers = await connection.query(`
            SELECT CustomerID, FullName, Phone
            FROM Customers
            ORDER BY FullName
        `);

        const services = await connection.query(`
            SELECT ServiceID, ServiceName, BasePrice
            FROM Services
            ORDER BY ServiceName
        `);

        const branches = await connection.query(`
            SELECT BranchID, BranchName, City
            FROM Branches
            ORDER BY BranchName
        `);

        res.render('edit-shipment', {
            shipment: shipmentResult[0],
            customers,
            services,
            branches
        });

    } catch (error) {
        console.error('Edit Shipment Page Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ù†Ù…Ø§ÛŒØ´ ØµÙØ­Ù‡ ÙˆÛŒØ±Ø§ÛŒØ´ Ù…Ø±Ø³ÙˆÙ„Ù‡.');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// Ø°Ø®ÛŒØ±Ù‡ ÙˆÛŒØ±Ø§ÛŒØ´ Ù…Ø±Ø³ÙˆÙ„Ù‡
// =====================================

app.post('/admin/shipments/:id/edit', async (req, res) => {
    let connection;

    try {
        const shipmentID = Number(req.params.id);

        const sender = Number(req.body.senderID);
        const receiver = Number(req.body.receiverID);
        const branch = Number(req.body.branchID);
        const service = Number(req.body.serviceID);
        const weight = Number(req.body.weight);
        const cost = Number(req.body.shippingCost);

        const originAddress = req.body.originAddress;
        const destinationAddress = req.body.destinationAddress;

        if (
            !Number.isInteger(shipmentID) || shipmentID <= 0 ||
            !Number.isInteger(sender) || sender <= 0 ||
            !Number.isInteger(receiver) || receiver <= 0 ||
            !Number.isInteger(branch) || branch <= 0 ||
            !Number.isInteger(service) || service <= 0 ||
            !Number.isFinite(weight) || weight <= 0 ||
            !Number.isFinite(cost) || cost < 0 ||
            typeof originAddress !== 'string' ||
            !originAddress.trim() ||
            typeof destinationAddress !== 'string' ||
            !destinationAddress.trim()
        ) {
            return res.status(400).send('Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆÛŒØ±Ø§ÛŒØ´ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³ØªÙ†Ø¯.');
        }

        const origin = originAddress.trim();
        const destination = destinationAddress.trim();

        if (origin.length > 500 || destination.length > 500) {
            return res.status(400).send('Ø¢Ø¯Ø±Ø³ ÙˆØ§Ø±Ø¯Ø´Ø¯Ù‡ Ø¨ÛŒØ´ Ø§Ø² Ø­Ø¯ Ø·ÙˆÙ„Ø§Ù†ÛŒ Ø§Ø³Øª.');
        }

        connection = await connectDB();

        // Ø¨Ø±Ø±Ø³ÛŒ ÙˆØ¬ÙˆØ¯ Ù…Ø±Ø³ÙˆÙ„Ù‡

        const existing = await connection.query(
            'SELECT ShipmentID FROM Shipments WHERE ShipmentID = ?',
            [shipmentID]
        );

        if (existing.length === 0) {
            return res.status(404).send('Ù…Ø±Ø³ÙˆÙ„Ù‡ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        // Ø¨Ø±Ø±Ø³ÛŒ ÙˆØ¬ÙˆØ¯ Ù…Ø´ØªØ±ÛŒâ€ŒÙ‡Ø§ØŒ Ø´Ø¹Ø¨Ù‡ Ùˆ Ø³Ø±ÙˆÛŒØ³

        const validation = await connection.query(`
            SELECT
                (SELECT COUNT(*) FROM Customers
                 WHERE CustomerID = ?) AS SenderExists,

                (SELECT COUNT(*) FROM Customers
                 WHERE CustomerID = ?) AS ReceiverExists,

                (SELECT COUNT(*) FROM Branches
                 WHERE BranchID = ?) AS BranchExists,

                (SELECT COUNT(*) FROM Services
                 WHERE ServiceID = ?) AS ServiceExists
        `, [sender, receiver, branch, service]);

        const valid = validation[0];

        if (
            !valid ||
            Number(valid.SenderExists) === 0 ||
            Number(valid.ReceiverExists) === 0 ||
            Number(valid.BranchExists) === 0 ||
            Number(valid.ServiceExists) === 0
        ) {
            return res.status(400).send(
                'Ù…Ø´ØªØ±ÛŒØŒ Ø´Ø¹Ø¨Ù‡ ÛŒØ§ Ø³Ø±ÙˆÛŒØ³ Ø§Ù†ØªØ®Ø§Ø¨â€ŒØ´Ø¯Ù‡ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.'
            );
        }

        // Ø°Ø®ÛŒØ±Ù‡ Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆÛŒØ±Ø§ÛŒØ´â€ŒØ´Ø¯Ù‡

        await connection.query(`
            UPDATE Shipments
            SET
                SenderID = ?,
                ReceiverID = ?,
                BranchID = ?,
                ServiceID = ?,
                Weight = ?,
                ShippingCost = ?,
                OriginAddress = ${sqlUnicode(origin)},
                DestinationAddress = ${sqlUnicode(destination)}
            WHERE ShipmentID = ?
        `, [
            sender,
            receiver,
            branch,
            service,
            weight,
            cost,
            shipmentID
        ]);

        console.log('Shipment Updated:', shipmentID);

        res.redirect('/admin');

    } catch (error) {
        console.error('Edit Shipment Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø°Ø®ÛŒØ±Ù‡ ÙˆÛŒØ±Ø§ÛŒØ´ Ù…Ø±Ø³ÙˆÙ„Ù‡.');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// Ø­Ø°Ù Ù…Ø±Ø³ÙˆÙ„Ù‡ Ùˆ ØªØ§Ø±ÛŒØ®Ú†Ù‡ Ø¢Ù†
// =====================================

app.post('/admin/shipments/:id/delete', async (req, res) => {
    let connection;

    try {
        const shipmentID = Number(req.params.id);

        if (!Number.isInteger(shipmentID) || shipmentID <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ù…Ø±Ø³ÙˆÙ„Ù‡ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.');
        }

        connection = await connectDB();

        const existing = await connection.query(
            'SELECT ShipmentID FROM Shipments WHERE ShipmentID = ?',
            [shipmentID]
        );

        if (existing.length === 0) {
            return res.status(404).send('Ù…Ø±Ø³ÙˆÙ„Ù‡ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        await connection.query('BEGIN TRANSACTION');

        try {
            // Ø§Ø¨ØªØ¯Ø§ Ø­Ø°Ù ØªØ§Ø±ÛŒØ®Ú†Ù‡ Ø¨Ø±Ø§ÛŒ Ø±Ø¹Ø§ÛŒØª Ø§Ø±ØªØ¨Ø§Ø· Ø¬Ø¯Ø§ÙˆÙ„

            await connection.query(
                'DELETE FROM ShipmentHistory WHERE ShipmentID = ?',
                [shipmentID]
            );

            // Ø³Ù¾Ø³ Ø­Ø°Ù Ø®ÙˆØ¯ Ù…Ø±Ø³ÙˆÙ„Ù‡

            await connection.query(
                'DELETE FROM Shipments WHERE ShipmentID = ?',
                [shipmentID]
            );

            await connection.query('COMMIT TRANSACTION');

        } catch (error) {
            await connection.query('ROLLBACK TRANSACTION');
            throw error;
        }

        console.log('Shipment Deleted:', shipmentID);

        res.redirect('/admin');

    } catch (error) {
        console.error('Delete Shipment Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø­Ø°Ù Ù…Ø±Ø³ÙˆÙ„Ù‡.');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// Ø±Ù‡Ú¯ÛŒØ±ÛŒ Ù…Ø±Ø³ÙˆÙ„Ù‡
// =====================================

app.get('/tracking', async (req, res) => {
    let connection;

    try {
        const trackingCode = req.query.code;

        if (
            typeof trackingCode !== 'string' ||
            !trackingCode.trim()
        ) {
            return res.status(400).send(
                'Ù„Ø·ÙØ§Ù‹ Ú©Ø¯ Ø±Ù‡Ú¯ÛŒØ±ÛŒ Ø±Ø§ ÙˆØ§Ø±Ø¯ Ú©Ù†ÛŒØ¯.'
            );
        }

        connection = await connectDB();

        const shipmentResult = await connection.query(`
            SELECT
                S.ShipmentID,
                S.TrackingCode,
                S.Status,
                S.Weight,
                S.ShippingCost,
                S.OriginAddress,
                S.DestinationAddress,
                S.CreatedAt,

                Sender.FullName AS SenderName,
                Sender.Phone AS SenderPhone,

                Receiver.FullName AS ReceiverName,
                Receiver.Phone AS ReceiverPhone,

                B.BranchName,
                SV.ServiceName

            FROM Shipments AS S

            LEFT JOIN Customers AS Sender
                ON S.SenderID = Sender.CustomerID

            LEFT JOIN Customers AS Receiver
                ON S.ReceiverID = Receiver.CustomerID

            LEFT JOIN Branches AS B
                ON S.BranchID = B.BranchID

            LEFT JOIN Services AS SV
                ON S.ServiceID = SV.ServiceID

            WHERE S.TrackingCode = ?
        `, [trackingCode.trim()]);

        if (shipmentResult.length === 0) {
            return res.status(404).send(
                'Ù…Ø±Ø³ÙˆÙ„Ù‡â€ŒØ§ÛŒ Ø¨Ø§ Ø§ÛŒÙ† Ú©Ø¯ Ø±Ù‡Ú¯ÛŒØ±ÛŒ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.'
            );
        }

        const shipment = shipmentResult[0];

        const historyResult = await connection.query(`
            SELECT
                Status,
                Description,
                EventDate
            FROM ShipmentHistory
            WHERE ShipmentID = ?
            ORDER BY EventDate ASC
        `, [shipment.ShipmentID]);

        res.render('tracking', {
            shipment,
            history: historyResult
        });

    } catch (error) {
        console.error('Tracking Error:', error);
        res.status(500).send(
            'Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ø§Ø·Ù„Ø§Ø¹Ø§Øª Ø±Ù‡Ú¯ÛŒØ±ÛŒ Ù…Ø±Ø³ÙˆÙ„Ù‡'
        );

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// CUSTOMER MANAGEMENT
// =====================================

// Ù†Ù…Ø§ÛŒØ´ ÙÙ‡Ø±Ø³Øª Ù…Ø´ØªØ±ÛŒØ§Ù†
app.get('/admin/customers', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                CustomerID,
                FullName,
                NationalCode,
                Phone,
                Address
            FROM Customers
            ORDER BY CustomerID DESC
        `);

        res.render('customers', {
            customers: result
        });

    } catch (error) {
        console.error('Customer List Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ø§Ø·Ù„Ø§Ø¹Ø§Øª Ù…Ø´ØªØ±ÛŒØ§Ù†');

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});


// =====================================
// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… Ø«Ø¨Øª Ù…Ø´ØªØ±ÛŒ Ø¬Ø¯ÛŒØ¯
// =====================================

app.get('/admin/customers/new', (req, res) => {
    res.render('new-customer');
});


// =====================================
// Ø°Ø®ÛŒØ±Ù‡ Ù…Ø´ØªØ±ÛŒ Ø¬Ø¯ÛŒØ¯ Ø¯Ø± Ø¯ÛŒØªØ§Ø¨ÛŒØ³
// =====================================

app.post('/admin/customers/new', async (req, res) => {
    let connection;

    try {
        const fullName = String(req.body.fullName || '').trim();
        const nationalCode = String(req.body.nationalCode || '').trim();
        const phone = String(req.body.phone || '').trim();
        const address = String(req.body.address || '').trim();

        // Ø§Ø¹ØªØ¨Ø§Ø±Ø³Ù†Ø¬ÛŒ Ø§Ø·Ù„Ø§Ø¹Ø§Øª
        if (!fullName || !phone) {
            return res.status(400).send(
                'Ù†Ø§Ù… Ù…Ø´ØªØ±ÛŒ Ùˆ Ø´Ù…Ø§Ø±Ù‡ ØªÙ„ÙÙ† Ø§Ù„Ø²Ø§Ù…ÛŒ Ù‡Ø³ØªÙ†Ø¯.'
            );
        }

        if (
            fullName.length > 150 ||
            phone.length > 20 ||
            address.length > 500
        ) {
            return res.status(400).send(
                'Ø·ÙˆÙ„ ÛŒÚ©ÛŒ Ø§Ø² Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆØ§Ø±Ø¯Ø´Ø¯Ù‡ Ø¨ÛŒØ´ Ø§Ø² Ø­Ø¯ Ù…Ø¬Ø§Ø² Ø§Ø³Øª.'
            );
        }

        if (
            nationalCode &&
            !/^\d{10}$/.test(nationalCode)
        ) {
            return res.status(400).send(
                'Ú©Ø¯ Ù…Ù„ÛŒ Ø¨Ø§ÛŒØ¯ Ø¯Ù‚ÛŒÙ‚Ø§Ù‹ Û±Û° Ø±Ù‚Ù… Ø¨Ø§Ø´Ø¯.'
            );
        }

        connection = await connectDB();

        // Ø¨Ø±Ø±Ø³ÛŒ ØªÚ©Ø±Ø§Ø±ÛŒ Ù†Ø¨ÙˆØ¯Ù† Ú©Ø¯ Ù…Ù„ÛŒ
        if (nationalCode) {
            const duplicate = await connection.query(
                `SELECT CustomerID
                 FROM Customers
                 WHERE NationalCode = ?`,
                [nationalCode]
            );

            if (duplicate.length > 0) {
                return res.status(400).send(
                    'Ø§ÛŒÙ† Ú©Ø¯ Ù…Ù„ÛŒ Ù‚Ø¨Ù„Ø§Ù‹ Ø«Ø¨Øª Ø´Ø¯Ù‡ Ø§Ø³Øª.'
                );
            }
        }

        // Ø«Ø¨Øª Ù…Ø´ØªØ±ÛŒ
        await connection.query(`
            INSERT INTO Customers
            (
                FullName,
                NationalCode,
                Phone,
                Address,
                CreatedAt
            )
            VALUES
            (
                ${sqlUnicode(fullName)},
                ${nationalCode ? sqlUnicode(nationalCode) : 'NULL'},
                ${sqlUnicode(phone)},
                ${address ? sqlUnicode(address) : 'NULL'},
                SYSDATETIME()
            )
        `);

        console.log('New Customer Registered:', fullName);

        res.redirect('/admin/customers');

    } catch (error) {
        console.error('Register Customer Error:', error);
        res.status(500).send(
            'Ø®Ø·Ø§ Ø¯Ø± Ø«Ø¨Øª Ù…Ø´ØªØ±ÛŒ: ' + error.message
        );

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});
// =====================================
// EDIT CUSTOMER
// =====================================

// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… ÙˆÛŒØ±Ø§ÛŒØ´ Ù…Ø´ØªØ±ÛŒ
app.get('/admin/customers/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ù…Ø´ØªØ±ÛŒ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const result = await connection.query(
            `SELECT CustomerID, FullName, NationalCode, Phone, Address
             FROM Customers
             WHERE CustomerID = ?`,
            [id]
        );

        if (result.length === 0) {
            return res.status(404).send('Ù…Ø´ØªØ±ÛŒ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        res.render('edit-customer', {
            customer: result[0]
        });

    } catch (error) {
        console.error('Edit Customer Page Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ø§Ø·Ù„Ø§Ø¹Ø§Øª Ù…Ø´ØªØ±ÛŒ.');

    } finally {
        if (connection) await connection.close();
    }
});

// Ø°Ø®ÛŒØ±Ù‡ ØªØºÛŒÛŒØ±Ø§Øª Ù…Ø´ØªØ±ÛŒ
app.post('/admin/customers/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);
        const fullName = String(req.body.fullName || '').trim();
        const nationalCode = String(req.body.nationalCode || '').trim();
        const phone = String(req.body.phone || '').trim();
        const address = String(req.body.address || '').trim();

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ù…Ø´ØªØ±ÛŒ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        if (!fullName || !phone) {
            return res.status(400).send('Ù†Ø§Ù… Ùˆ Ø´Ù…Ø§Ø±Ù‡ ØªÙ„ÙÙ† Ø§Ù„Ø²Ø§Ù…ÛŒ Ù‡Ø³ØªÙ†Ø¯.');
        }

        if (
            fullName.length > 150 ||
            phone.length > 20 ||
            address.length > 500
        ) {
            return res.status(400).send('Ø·ÙˆÙ„ Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆØ§Ø±Ø¯Ø´Ø¯Ù‡ Ø¨ÛŒØ´ Ø§Ø² Ø­Ø¯ Ù…Ø¬Ø§Ø² Ø§Ø³Øª.');
        }

        if (nationalCode && !/^\d{10}$/.test(nationalCode)) {
            return res.status(400).send('Ú©Ø¯ Ù…Ù„ÛŒ Ø¨Ø§ÛŒØ¯ Ø¯Ù‚ÛŒÙ‚Ø§Ù‹ Û±Û° Ø±Ù‚Ù… Ø¨Ø§Ø´Ø¯.');
        }

        connection = await connectDB();

        const existing = await connection.query(
            `SELECT CustomerID FROM Customers WHERE CustomerID = ?`,
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).send('Ù…Ø´ØªØ±ÛŒ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        if (nationalCode) {
            const duplicate = await connection.query(
                `SELECT CustomerID
                 FROM Customers
                 WHERE NationalCode = ? AND CustomerID <> ?`,
                [nationalCode, id]
            );

            if (duplicate.length > 0) {
                return res.status(400).send('Ø§ÛŒÙ† Ú©Ø¯ Ù…Ù„ÛŒ Ø¨Ø±Ø§ÛŒ Ù…Ø´ØªØ±ÛŒ Ø¯ÛŒÚ¯Ø±ÛŒ Ø«Ø¨Øª Ø´Ø¯Ù‡ Ø§Ø³Øª.');
            }
        }

        await connection.query(`
            UPDATE Customers
            SET
                FullName = ${sqlUnicode(fullName)},
                NationalCode = ${nationalCode ? sqlUnicode(nationalCode) : 'NULL'},
                Phone = ${sqlUnicode(phone)},
                Address = ${address ? sqlUnicode(address) : 'NULL'}
            WHERE CustomerID = ${id}
        `);

        console.log('Customer Updated:', fullName);

        res.redirect('/admin/customers');

    } catch (error) {
        console.error('Update Customer Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± ÙˆÛŒØ±Ø§ÛŒØ´ Ù…Ø´ØªØ±ÛŒ: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});
// =====================================
// DELETE CUSTOMER
// =====================================

app.post('/admin/customers/:id/delete', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ù…Ø´ØªØ±ÛŒ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        // Ø¨Ø±Ø±Ø³ÛŒ ÙˆØ¬ÙˆØ¯ Ù…Ø´ØªØ±ÛŒ
        const customer = await connection.query(
            `SELECT CustomerID FROM Customers WHERE CustomerID = ?`,
            [id]
        );

        if (customer.length === 0) {
            return res.status(404).send('Ù…Ø´ØªØ±ÛŒ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        // Ø¨Ø±Ø±Ø³ÛŒ Ø§Ø±ØªØ¨Ø§Ø· Ù…Ø´ØªØ±ÛŒ Ø¨Ø§ Ù…Ø±Ø³ÙˆÙ„Ø§Øª
        const shipments = await connection.query(
            `SELECT COUNT(*) AS Total
             FROM Shipments
             WHERE SenderID = ? OR ReceiverID = ?`,
            [id, id]
        );

        if (Number(shipments[0].Total) > 0) {
            return res.status(400).send(
                'Ø§ÛŒÙ† Ù…Ø´ØªØ±ÛŒ Ø¯Ø§Ø±Ø§ÛŒ Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø«Ø¨Øªâ€ŒØ´Ø¯Ù‡ Ø§Ø³Øª Ùˆ Ø§Ù…Ú©Ø§Ù† Ø­Ø°Ù Ø§Ùˆ ÙˆØ¬ÙˆØ¯ Ù†Ø¯Ø§Ø±Ø¯.'
            );
        }

        // Ø­Ø°Ù Ù…Ø´ØªØ±ÛŒ
        await connection.query(
            `DELETE FROM Customers WHERE CustomerID = ?`,
            [id]
        );

        console.log('Customer Deleted:', id);

        res.redirect('/admin/customers');

    } catch (error) {
        console.error('Delete Customer Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø­Ø°Ù Ù…Ø´ØªØ±ÛŒ: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// =====================================
// BRANCH MANAGEMENT
// =====================================

// Ù†Ù…Ø§ÛŒØ´ ÙÙ‡Ø±Ø³Øª Ø´Ø¹Ø¨
app.get('/admin/branches', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                BranchID,
                BranchName,
                City,
                Address,
                Phone
            FROM Branches
            ORDER BY BranchID DESC
        `);

        res.render('branches', {
            branches: result
        });

    } catch (error) {
        console.error('Branch List Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª ÙÙ‡Ø±Ø³Øª Ø´Ø¹Ø¨');

    } finally {
        if (connection) await connection.close();
    }
});


// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… Ø«Ø¨Øª Ø´Ø¹Ø¨Ù‡ Ø¬Ø¯ÛŒØ¯
app.get('/admin/branches/new', (req, res) => {
    res.render('new-branch');
});


// Ù†Ù…Ø§ÛŒØ´ Ø¬Ø²Ø¦ÛŒØ§Øª Ø´Ø¹Ø¨Ù‡
app.get('/admin/branches/:id', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ø´Ø¹Ø¨Ù‡ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const result = await connection.query(
            `SELECT BranchID, BranchName, City, Address, Phone
             FROM Branches
             WHERE BranchID = ?`,
            [id]
        );

        if (result.length === 0) {
            return res.status(404).send('Ø´Ø¹Ø¨Ù‡ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        res.render('branch-details', {
            branch: result[0]
        });

    } catch (error) {
        console.error('Branch Details Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ø¬Ø²Ø¦ÛŒØ§Øª Ø´Ø¹Ø¨Ù‡');

    } finally {
        if (connection) await connection.close();
    }
});


// Ø«Ø¨Øª Ø´Ø¹Ø¨Ù‡ Ø¬Ø¯ÛŒØ¯ Ø¯Ø± Ø¯ÛŒØªØ§Ø¨ÛŒØ³
app.post('/admin/branches/new', async (req, res) => {
    let connection;

    try {
        const branchName = String(req.body.branchName || '').trim();
        const city = String(req.body.city || '').trim();
        const address = String(req.body.address || '').trim();
        const phone = String(req.body.phone || '').trim();

        if (!branchName || !city) {
            return res.status(400).send('Ù†Ø§Ù… Ø´Ø¹Ø¨Ù‡ Ùˆ Ø´Ù‡Ø± Ø§Ù„Ø²Ø§Ù…ÛŒ Ù‡Ø³ØªÙ†Ø¯.');
        }

        if (
            branchName.length > 150 ||
            city.length > 100 ||
            address.length > 500 ||
            phone.length > 20
        ) {
            return res.status(400).send('Ø·ÙˆÙ„ Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆØ§Ø±Ø¯Ø´Ø¯Ù‡ Ø¨ÛŒØ´ Ø§Ø² Ø­Ø¯ Ù…Ø¬Ø§Ø² Ø§Ø³Øª.');
        }

        connection = await connectDB();

        await connection.query(`
            INSERT INTO Branches
            (BranchName, City, Address, Phone)
            VALUES (
                ${sqlUnicode(branchName)},
                ${sqlUnicode(city)},
                ${address ? sqlUnicode(address) : 'NULL'},
                ${phone ? sqlUnicode(phone) : 'NULL'}
            )
        `);

        console.log('New Branch Registered:', branchName);

        res.redirect('/admin/branches');

    } catch (error) {
        console.error('Register Branch Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø«Ø¨Øª Ø´Ø¹Ø¨Ù‡: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// =====================================
// EDIT BRANCH
// =====================================

// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… ÙˆÛŒØ±Ø§ÛŒØ´ Ø´Ø¹Ø¨Ù‡
app.get('/admin/branches/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ø´Ø¹Ø¨Ù‡ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const result = await connection.query(
            `SELECT BranchID, BranchName, City, Address, Phone
             FROM Branches
             WHERE BranchID = ?`,
            [id]
        );

        if (result.length === 0) {
            return res.status(404).send('Ø´Ø¹Ø¨Ù‡ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        res.render('edit-branch', {
            branch: result[0]
        });

    } catch (error) {
        console.error('Edit Branch Page Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ø§Ø·Ù„Ø§Ø¹Ø§Øª Ø´Ø¹Ø¨Ù‡.');

    } finally {
        if (connection) await connection.close();
    }
});


// Ø°Ø®ÛŒØ±Ù‡ ØªØºÛŒÛŒØ±Ø§Øª Ø´Ø¹Ø¨Ù‡
app.post('/admin/branches/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);
        const branchName = String(req.body.branchName || '').trim();
        const city = String(req.body.city || '').trim();
        const address = String(req.body.address || '').trim();
        const phone = String(req.body.phone || '').trim();

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ø´Ø¹Ø¨Ù‡ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        if (!branchName || !city) {
            return res.status(400).send('Ù†Ø§Ù… Ø´Ø¹Ø¨Ù‡ Ùˆ Ø´Ù‡Ø± Ø§Ù„Ø²Ø§Ù…ÛŒ Ù‡Ø³ØªÙ†Ø¯.');
        }

        if (
            branchName.length > 150 ||
            city.length > 100 ||
            address.length > 500 ||
            phone.length > 20
        ) {
            return res.status(400).send('Ø·ÙˆÙ„ Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆØ§Ø±Ø¯Ø´Ø¯Ù‡ Ø¨ÛŒØ´ Ø§Ø² Ø­Ø¯ Ù…Ø¬Ø§Ø² Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const existing = await connection.query(
            `SELECT BranchID FROM Branches WHERE BranchID = ?`,
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).send('Ø´Ø¹Ø¨Ù‡ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        await connection.query(`
            UPDATE Branches
            SET
                BranchName = ${sqlUnicode(branchName)},
                City = ${sqlUnicode(city)},
                Address = ${address ? sqlUnicode(address) : 'NULL'},
                Phone = ${phone ? sqlUnicode(phone) : 'NULL'}
            WHERE BranchID = ${id}
        `);

        console.log('Branch Updated:', branchName);

        res.redirect('/admin/branches');

    } catch (error) {
        console.error('Update Branch Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± ÙˆÛŒØ±Ø§ÛŒØ´ Ø´Ø¹Ø¨Ù‡: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// =====================================
// DELETE BRANCH
// =====================================

app.post('/admin/branches/:id/delete', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ø´Ø¹Ø¨Ù‡ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        // Ø¨Ø±Ø±Ø³ÛŒ ÙˆØ¬ÙˆØ¯ Ø´Ø¹Ø¨Ù‡
        const branch = await connection.query(
            `SELECT BranchID FROM Branches WHERE BranchID = ?`,
            [id]
        );

        if (branch.length === 0) {
            return res.status(404).send('Ø´Ø¹Ø¨Ù‡ Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        // Ø¨Ø±Ø±Ø³ÛŒ Ù…Ø±Ø³ÙˆÙ„Ø§Øª ÙˆØ§Ø¨Ø³ØªÙ‡ Ø¨Ù‡ Ø´Ø¹Ø¨Ù‡
        const shipments = await connection.query(
            `SELECT COUNT(*) AS Total
             FROM Shipments
             WHERE BranchID = ?`,
            [id]
        );

        if (Number(shipments[0].Total) > 0) {
            return res.status(400).send(
                'Ø§ÛŒÙ† Ø´Ø¹Ø¨Ù‡ Ø¯Ø§Ø±Ø§ÛŒ Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø«Ø¨Øªâ€ŒØ´Ø¯Ù‡ Ø§Ø³Øª Ùˆ Ø§Ù…Ú©Ø§Ù† Ø­Ø°Ù Ø¢Ù† ÙˆØ¬ÙˆØ¯ Ù†Ø¯Ø§Ø±Ø¯.'
            );
        }

        // Ø­Ø°Ù Ø´Ø¹Ø¨Ù‡
        await connection.query(
            `DELETE FROM Branches WHERE BranchID = ?`,
            [id]
        );

        console.log('Branch Deleted:', id);

        res.redirect('/admin/branches');

    } catch (error) {
        console.error('Delete Branch Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø­Ø°Ù Ø´Ø¹Ø¨Ù‡: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// =====================================
// SERVICE MANAGEMENT
// =====================================

// Ù†Ù…Ø§ÛŒØ´ ÙÙ‡Ø±Ø³Øª Ø®Ø¯Ù…Ø§Øª
app.get('/admin/services', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                ServiceID,
                ServiceName,
                BasePrice,
                Description,
                IsActive
            FROM Services
            ORDER BY ServiceID DESC
        `);

        res.render('services', {
            services: result
        });

    } catch (error) {
        console.error('Service List Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª ÙÙ‡Ø±Ø³Øª Ø®Ø¯Ù…Ø§Øª');

    } finally {
        if (connection) await connection.close();
    }
});


// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… Ø«Ø¨Øª Ø®Ø¯Ù…Øª Ø¬Ø¯ÛŒØ¯
app.get('/admin/services/new', (req, res) => {
    res.render('new-service');
});


// Ø«Ø¨Øª Ø®Ø¯Ù…Øª Ø¬Ø¯ÛŒØ¯
app.post('/admin/services/new', async (req, res) => {
    let connection;

    try {
        const serviceName = String(req.body.serviceName || '').trim();
        const description = String(req.body.description || '').trim();
        const basePrice = Number(req.body.basePrice);
        const activeValue = String(req.body.isActive);

        if (
            !serviceName ||
            serviceName.length > 150 ||
            !Number.isFinite(basePrice) ||
            basePrice < 0 ||
            description.length > 1000 ||
            !['0', '1'].includes(activeValue)
        ) {
            return res.status(400).send('Ø§Ø·Ù„Ø§Ø¹Ø§Øª Ø®Ø¯Ù…Øª Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³ØªÙ†Ø¯.');
        }

        const isActive = Number(activeValue);

        connection = await connectDB();

        await connection.query(`
            INSERT INTO Services
            (
                ServiceName,
                BasePrice,
                Description,
                IsActive
            )
            VALUES
            (
                ${sqlUnicode(serviceName)},
                ${basePrice},
                ${description ? sqlUnicode(description) : 'NULL'},
                ${isActive}
            )
        `);

        console.log('New Service Registered:', serviceName);

        res.redirect('/admin/services');

    } catch (error) {
        console.error('Register Service Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø«Ø¨Øª Ø®Ø¯Ù…Øª: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// Ù†Ù…Ø§ÛŒØ´ Ø¬Ø²Ø¦ÛŒØ§Øª Ø®Ø¯Ù…Øª
app.get('/admin/services/:id', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ø®Ø¯Ù…Øª Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                ServiceID,
                ServiceName,
                BasePrice,
                Description,
                IsActive
            FROM Services
            WHERE ServiceID = ?
        `, [id]);

        if (result.length === 0) {
            return res.status(404).send('Ø®Ø¯Ù…Øª Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        res.render('service-details', {
            service: result[0]
        });

    } catch (error) {
        console.error('Service Details Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª Ø¬Ø²Ø¦ÛŒØ§Øª Ø®Ø¯Ù…Øª');

    } finally {
        if (connection) await connection.close();
    }
});


// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… ÙˆÛŒØ±Ø§ÛŒØ´ Ø®Ø¯Ù…Øª
app.get('/admin/services/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ø®Ø¯Ù…Øª Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                ServiceID,
                ServiceName,
                BasePrice,
                Description,
                IsActive
            FROM Services
            WHERE ServiceID = ?
        `, [id]);

        if (result.length === 0) {
            return res.status(404).send('Ø®Ø¯Ù…Øª Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        res.render('edit-service', {
            service: result[0]
        });

    } catch (error) {
        console.error('Edit Service Page Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ù†Ù…Ø§ÛŒØ´ ØµÙØ­Ù‡ ÙˆÛŒØ±Ø§ÛŒØ´ Ø®Ø¯Ù…Øª');

    } finally {
        if (connection) await connection.close();
    }
});


// Ø°Ø®ÛŒØ±Ù‡ ØªØºÛŒÛŒØ±Ø§Øª Ø®Ø¯Ù…Øª
app.post('/admin/services/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);
        const serviceName = String(req.body.serviceName || '').trim();
        const description = String(req.body.description || '').trim();
        const basePrice = Number(req.body.basePrice);
        const activeValue = String(req.body.isActive);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ø®Ø¯Ù…Øª Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        if (
            !serviceName ||
            serviceName.length > 150 ||
            !Number.isFinite(basePrice) ||
            basePrice < 0 ||
            description.length > 1000 ||
            !['0', '1'].includes(activeValue)
        ) {
            return res.status(400).send('Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆÛŒØ±Ø§ÛŒØ´ Ø®Ø¯Ù…Øª Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³ØªÙ†Ø¯.');
        }

        const isActive = Number(activeValue);

        connection = await connectDB();

        const existing = await connection.query(
            'SELECT ServiceID FROM Services WHERE ServiceID = ?',
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).send('Ø®Ø¯Ù…Øª Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        await connection.query(`
            UPDATE Services
            SET
                ServiceName = ${sqlUnicode(serviceName)},
                BasePrice = ${basePrice},
                Description = ${description ? sqlUnicode(description) : 'NULL'},
                IsActive = ${isActive}
            WHERE ServiceID = ${id}
        `);

        console.log('Service Updated:', serviceName);

        res.redirect('/admin/services');

    } catch (error) {
        console.error('Update Service Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± ÙˆÛŒØ±Ø§ÛŒØ´ Ø®Ø¯Ù…Øª: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// Ø­Ø°Ù Ø®Ø¯Ù…Øª
app.post('/admin/services/:id/delete', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ø®Ø¯Ù…Øª Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const service = await connection.query(
            'SELECT ServiceID FROM Services WHERE ServiceID = ?',
            [id]
        );

        if (service.length === 0) {
            return res.status(404).send('Ø®Ø¯Ù…Øª Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        // Ø¨Ø±Ø±Ø³ÛŒ Ø§Ø³ØªÙØ§Ø¯Ù‡ Ø§Ø² Ø®Ø¯Ù…Øª Ø¯Ø± Ù…Ø±Ø³ÙˆÙ„Ø§Øª
        const shipments = await connection.query(`
            SELECT COUNT(*) AS Total
            FROM Shipments
            WHERE ServiceID = ?
        `, [id]);

        if (Number(shipments[0].Total) > 0) {
            return res.status(400).send(
                'Ø§ÛŒÙ† Ø®Ø¯Ù…Øª Ø¨Ø±Ø§ÛŒ Ù…Ø±Ø³ÙˆÙ„Ù‡ Ø«Ø¨Øªâ€ŒØ´Ø¯Ù‡ Ø§Ø³ØªÙØ§Ø¯Ù‡ Ø´Ø¯Ù‡ Ø§Ø³Øª Ùˆ Ø§Ù…Ú©Ø§Ù† Ø­Ø°Ù Ø¢Ù† ÙˆØ¬ÙˆØ¯ Ù†Ø¯Ø§Ø±Ø¯.'
            );
        }

        await connection.query(
            'DELETE FROM Services WHERE ServiceID = ?',
            [id]
        );

        console.log('Service Deleted:', id);

        res.redirect('/admin/services');

    } catch (error) {
        console.error('Delete Service Error:', error);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ø­Ø°Ù Ø®Ø¯Ù…Øª: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// =====================================
 // =====================================
 // EMPLOYEE PERMISSIONS MANAGEMENT
 // =====================================

app.get('/admin/permissions', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const employees = await connection.query(`
            SELECT
                U.UserID,
                U.Username,
                U.FullName,
                U.IsActive,
                P.CanViewShipments,
                P.CanCreateShipments,
                P.CanEditShipments,
                P.CanDeleteShipments,
                P.CanManageCustomers,
                P.CanManageBranches,
                P.CanManageServices,
                P.CanViewReports
            FROM Users U
            LEFT JOIN UserPermissions P ON U.UserID = P.UserID
            WHERE U.Role = 'employee'
            ORDER BY U.UserID DESC
        `);

        return res.render('employee-permissions', {
            employees
        });

    } catch (error) {
        console.error('Employee Permissions Page Error:', error.message);
        return res.status(500).send('Could not load employee permissions.');

    } finally {
        if (connection) await connection.close();
    }
});


app.post('/admin/permissions/:id', async (req, res) => {
    let connection;

    try {
        const userId = Number(req.params.id);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).send('Invalid employee ID.');
        }

        const flag = value =>
            ['1', 'on', 'true'].includes(String(value).toLowerCase()) ? 1 : 0;

        const permissions = [
            flag(req.body.CanViewShipments),
            flag(req.body.CanCreateShipments),
            flag(req.body.CanEditShipments),
            flag(req.body.CanDeleteShipments),
            flag(req.body.CanManageCustomers),
            flag(req.body.CanManageBranches),
            flag(req.body.CanManageServices),
            flag(req.body.CanViewReports)
        ];

        const activeValue = String(req.body.IsActive ?? '');

        if (!['0', '1'].includes(activeValue)) {
            return res.status(400).send('Invalid account status.');
        }

        connection = await connectDB();

        const employee = await connection.query(`
            SELECT UserID
            FROM Users
            WHERE UserID = ? AND Role = 'employee'
        `, [userId]);

        if (employee.length === 0) {
            return res.status(404).send('Employee not found.');
        }

        const existing = await connection.query(`
            SELECT PermissionID
            FROM UserPermissions
            WHERE UserID = ?
        `, [userId]);

        if (existing.length > 0) {
            await connection.query(`
                UPDATE UserPermissions
                SET
                    CanViewShipments = ?,
                    CanCreateShipments = ?,
                    CanEditShipments = ?,
                    CanDeleteShipments = ?,
                    CanManageCustomers = ?,
                    CanManageBranches = ?,
                    CanManageServices = ?,
                    CanViewReports = ?
                WHERE UserID = ?
            `, [...permissions, userId]);
        } else {
            await connection.query(`
                INSERT INTO UserPermissions (
                    UserID,
                    CanViewShipments,
                    CanCreateShipments,
                    CanEditShipments,
                    CanDeleteShipments,
                    CanManageCustomers,
                    CanManageBranches,
                    CanManageServices,
                    CanViewReports
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [userId, ...permissions]);
        }

        await connection.query(`
            UPDATE Users
            SET IsActive = ?
            WHERE UserID = ? AND Role = 'employee'
        `, [Number(activeValue), userId]);

        console.log('Employee permissions updated:', userId);

        return res.redirect('/admin/permissions');

    } catch (error) {
        console.error('Save Employee Permissions Error:', error.message);
        return res.status(500).send('Could not save employee permissions.');

    } finally {
        if (connection) await connection.close();
    }
});


// USER MANAGEMENT
// =====================================

// Ù†Ù…Ø§ÛŒØ´ ÙÙ‡Ø±Ø³Øª Ú©Ø§Ø±Ø¨Ø±Ø§Ù†
app.get('/admin/users', async (req, res) => {
    let connection;

    try {
        connection = await connectDB();

        const users = await connection.query(`
            SELECT
                UserID,
                Username,
                FullName,
                Role,
                IsActive,
                CreatedAt
            FROM Users
            ORDER BY UserID DESC
        `);

        res.render('users', {
            users
        });

    } catch (error) {
        console.error('User List Error:', error.message);

        res.status(500).send(
            'Ø®Ø·Ø§ Ø¯Ø± Ø¯Ø±ÛŒØ§ÙØª ÙÙ‡Ø±Ø³Øª Ú©Ø§Ø±Ø¨Ø±Ø§Ù†: ' + error.message
        );

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});


// =====================================
// Ù†Ù…Ø§ÛŒØ´ ÙØ±Ù… Ø§ÙØ²ÙˆØ¯Ù† Ú©Ø§Ø±Ø¨Ø±
// =====================================

app.get('/admin/users/new', (req, res) => {
    res.render('new-user');
});


// =====================================
// Ø«Ø¨Øª Ú©Ø§Ø±Ø¨Ø± Ø¬Ø¯ÛŒØ¯
// =====================================

app.post('/admin/users/new', async (req, res) => {
    let connection;

    try {
        const fullName = String(req.body.fullName || '').trim();
        const username = String(req.body.username || '').trim();
        const password = String(req.body.password || '');
        const confirmPassword = String(req.body.confirmPassword || '');
        const role = String(req.body.role || '');
        const activeValue = String(req.body.isActive ?? '');

        if (!fullName || !username || !password || !confirmPassword) {
            return res.status(400).send('Please complete all required fields.');
        }

        if (fullName.length > 100 || username.length > 50) {
            return res.status(400).send('Name or username is too long.');
        }

        if (
            password.length < 8 ||
            Buffer.byteLength(password, 'utf8') > 72
        ) {
            return res.status(400).send('Password must be 8 to 72 bytes.');
        }

        if (password !== confirmPassword) {
            return res.status(400).send('Passwords do not match.');
        }

        if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
            return res.status(400).send('Invalid username.');
        }

        if (!['admin', 'employee'].includes(role)) {
            return res.status(400).send('Invalid user role.');
        }

        if (!['0', '1'].includes(activeValue)) {
            return res.status(400).send('Invalid account status.');
        }

        const isActive = Number(activeValue);
        const passwordHash = await bcrypt.hash(password, 12);

        connection = await connectDB();

        const duplicate = await connection.query(`
            SELECT UserID
            FROM Users
            WHERE Username = ?
        `, [username]);

        if (duplicate.length > 0) {
            return res.status(400).send('This username already exists.');
        }

        await connection.query(`
            DECLARE @NewUserID INT;

            INSERT INTO Users
            (
                Username,
                PasswordHash,
                FullName,
                Role,
                IsActive,
                CreatedAt
            )
            VALUES (?, ?, ?, ?, ?, SYSDATETIME());

            SET @NewUserID = CONVERT(INT, SCOPE_IDENTITY());

            IF ? = 'employee'
            BEGIN
                INSERT INTO dbo.UserPermissions (UserID)
                VALUES (@NewUserID);
            END
        `, [
            username,
            passwordHash,
            fullName,
            role,
            isActive,
            role
        ]);

        console.log('New User Registered:', username);
        return res.redirect('/admin/users');

    } catch (error) {
        console.error('Register User Error:', error.message);

        if (error.message && error.message.includes('duplicate')) {
            return res.status(400).send('This username already exists.');
        }

        return res.status(500).send('User registration failed.');

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});

app.get('/admin/users/:id/edit', async (req, res) => {
    let connection;

    try {
        const userId = Number(req.params.id);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ú©Ø§Ø±Ø¨Ø± Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        const result = await connection.query(`
            SELECT
                UserID,
                Username,
                FullName,
                Role,
                IsActive
            FROM Users
            WHERE UserID = ?
        `, [userId]);

        if (result.length === 0) {
            return res.status(404).send('Ú©Ø§Ø±Ø¨Ø± Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        res.render('edit-user', {
            user: result[0]
        });

    } catch (error) {
        console.error('Edit User Page Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± Ù†Ù…Ø§ÛŒØ´ ØµÙØ­Ù‡ ÙˆÛŒØ±Ø§ÛŒØ´ Ú©Ø§Ø±Ø¨Ø±.');

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});


// =====================================
// Ø°Ø®ÛŒØ±Ù‡ ØªØºÛŒÛŒØ±Ø§Øª Ú©Ø§Ø±Ø¨Ø±
// =====================================

app.post('/admin/users/:id/edit', async (req, res) => {
    let connection;

    try {
        const userId = Number(req.params.id);

        const fullName = String(req.body.fullName || '').trim();
        const username = String(req.body.username || '').trim();
        const role = String(req.body.role || '');
        const activeValue = String(req.body.isActive ?? '');
        const password = String(req.body.password || '');
        const confirmPassword = String(req.body.confirmPassword || '');

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ú©Ø§Ø±Ø¨Ø± Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        if (!fullName || !username) {
            return res.status(400).send('Ù†Ø§Ù… Ùˆ Ù†Ø§Ù… Ú©Ø§Ø±Ø¨Ø±ÛŒ Ø§Ù„Ø²Ø§Ù…ÛŒ Ù‡Ø³ØªÙ†Ø¯.');
        }

        if (fullName.length > 100 || username.length > 50) {
            return res.status(400).send('Ø·ÙˆÙ„ Ù†Ø§Ù… ÛŒØ§ Ù†Ø§Ù… Ú©Ø§Ø±Ø¨Ø±ÛŒ Ø¨ÛŒØ´ Ø§Ø² Ø­Ø¯ Ù…Ø¬Ø§Ø² Ø§Ø³Øª.');
        }

        if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
            return res.status(400).send(
                'Ù†Ø§Ù… Ú©Ø§Ø±Ø¨Ø±ÛŒ Ø¨Ø§ÛŒØ¯ Ø¨ÛŒÙ† Û³ ØªØ§ ÛµÛ° Ú©Ø§Ø±Ø§Ú©ØªØ± Ùˆ Ø´Ø§Ù…Ù„ Ø­Ø±ÙˆÙ Ø§Ù†Ú¯Ù„ÛŒØ³ÛŒØŒ Ø¹Ø¯Ø¯ ÛŒØ§ _ Ø¨Ø§Ø´Ø¯.'
            );
        }

        if (!['admin', 'employee'].includes(role)) {
            return res.status(400).send('Ù†Ù‚Ø´ Ø§Ù†ØªØ®Ø§Ø¨â€ŒØ´Ø¯Ù‡ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.');
        }

        if (!['0', '1'].includes(activeValue)) {
            return res.status(400).send('ÙˆØ¶Ø¹ÛŒØª Ø­Ø³Ø§Ø¨ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.');
        }

        if (password || confirmPassword) {
            if (
                password.length < 8 ||
                Buffer.byteLength(password, 'utf8') > 72
            ) {
                return res.status(400).send(
                    'Ø±Ù…Ø² Ø¹Ø¨ÙˆØ± Ø¨Ø§ÛŒØ¯ Ø­Ø¯Ø§Ù‚Ù„ Û¸ Ú©Ø§Ø±Ø§Ú©ØªØ± Ùˆ Ø­Ø¯Ø§Ú©Ø«Ø± Û·Û² Ø¨Ø§ÛŒØª Ø¨Ø§Ø´Ø¯.'
                );
            }

            if (password !== confirmPassword) {
                return res.status(400).send(
                    'Ø±Ù…Ø² Ø¹Ø¨ÙˆØ± Ø¬Ø¯ÛŒØ¯ Ùˆ ØªÚ©Ø±Ø§Ø± Ø¢Ù† ÛŒÚ©Ø³Ø§Ù† Ù†ÛŒØ³ØªÙ†Ø¯.'
                );
            }
        }

        connection = await connectDB();

        // Ø¨Ø±Ø±Ø³ÛŒ ÙˆØ¬ÙˆØ¯ Ú©Ø§Ø±Ø¨Ø±
        const existingUser = await connection.query(`
            SELECT UserID
            FROM Users
            WHERE UserID = ?
        `, [userId]);

        if (existingUser.length === 0) {
            return res.status(404).send('Ú©Ø§Ø±Ø¨Ø± Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        // Ø¨Ø±Ø±Ø³ÛŒ ØªÚ©Ø±Ø§Ø±ÛŒ Ù†Ø¨ÙˆØ¯Ù† Ù†Ø§Ù… Ú©Ø§Ø±Ø¨Ø±ÛŒ
        const duplicate = await connection.query(`
            SELECT UserID
            FROM Users
            WHERE Username = ?
              AND UserID <> ?
        `, [username, userId]);

        if (duplicate.length > 0) {
            return res.status(400).send(
                'Ø§ÛŒÙ† Ù†Ø§Ù… Ú©Ø§Ø±Ø¨Ø±ÛŒ Ù‚Ø¨Ù„Ø§Ù‹ Ø¨Ø±Ø§ÛŒ Ú©Ø§Ø±Ø¨Ø± Ø¯ÛŒÚ¯Ø±ÛŒ Ø«Ø¨Øª Ø´Ø¯Ù‡ Ø§Ø³Øª.'
            );
        }

        const isActive = Number(activeValue);

        // Ø§Ú¯Ø± Ø±Ù…Ø² Ø¹Ø¨ÙˆØ± Ø¬Ø¯ÛŒØ¯ ÙˆØ§Ø±Ø¯ Ø´Ø¯Ù‡ Ø¨Ø§Ø´Ø¯ØŒ Ø¢Ù† Ø±Ø§ ØªØºÛŒÛŒØ± Ø¨Ø¯Ù‡
        if (password) {
            const passwordHash = await bcrypt.hash(password, 12);

            await connection.query(`
                UPDATE Users
                SET
                    Username = ?,
                    FullName = ${sqlUnicode(fullName)},
                    Role = ?,
                    IsActive = ?,
                    PasswordHash = ?
                WHERE UserID = ?
            `, [
                username,
                role,
                isActive,
                passwordHash,
                userId
            ]);

        } else {
            // Ø¯Ø± ØºÛŒØ± Ø§ÛŒÙ† ØµÙˆØ±Øª Ø±Ù…Ø² Ù‚Ø¨Ù„ÛŒ Ø­ÙØ¸ Ù…ÛŒâ€ŒØ´ÙˆØ¯
            await connection.query(`
                UPDATE Users
                SET
                    Username = ?,
                    FullName = ${sqlUnicode(fullName)},
                    Role = ?,
                    IsActive = ?
                WHERE UserID = ?
            `, [
                username,
                role,
                isActive,
                userId
            ]);
        }

        console.log('User Updated:', userId);

        res.redirect('/admin/users');

    } catch (error) {
        console.error('Update User Error:', error.message);
        res.status(500).send('Ø®Ø·Ø§ Ø¯Ø± ÙˆÛŒØ±Ø§ÛŒØ´ Ø§Ø·Ù„Ø§Ø¹Ø§Øª Ú©Ø§Ø±Ø¨Ø±: ' + error.message);

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});


// =====================================
// Ø­Ø°Ù Ú©Ø§Ø±Ø¨Ø±
// =====================================

app.post('/admin/users/:id/delete', async (req, res) => {
    let connection;

    try {
        const userId = Number(req.params.id);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).send('Ø´Ù†Ø§Ø³Ù‡ Ú©Ø§Ø±Ø¨Ø± Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.');
        }

        connection = await connectDB();

        // Ø¨Ø±Ø±Ø³ÛŒ ÙˆØ¬ÙˆØ¯ Ú©Ø§Ø±Ø¨Ø±
        const userResult = await connection.query(`
            SELECT UserID, Username, Role
            FROM Users
            WHERE UserID = ?
        `, [userId]);

        if (userResult.length === 0) {
            return res.status(404).send('Ú©Ø§Ø±Ø¨Ø± Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
        }

        const user = userResult[0];

        // Ø¬Ù„ÙˆÚ¯ÛŒØ±ÛŒ Ø§Ø² Ø­Ø°Ù Ø¢Ø®Ø±ÛŒÙ† Ù…Ø¯ÛŒØ± Ø³Ø§Ù…Ø§Ù†Ù‡
        if (user.Role === 'admin') {
            const admins = await connection.query(`
                SELECT COUNT(*) AS AdminCount
                FROM Users
                WHERE Role = 'admin'
            `);

            const adminCount = Number(admins[0].AdminCount);

            if (adminCount <= 1) {
                return res.status(400).send(
                    'Ø§Ù…Ú©Ø§Ù† Ø­Ø°Ù Ø¢Ø®Ø±ÛŒÙ† Ù…Ø¯ÛŒØ± Ø³Ø§Ù…Ø§Ù†Ù‡ ÙˆØ¬ÙˆØ¯ Ù†Ø¯Ø§Ø±Ø¯.'
                );
            }
        }

        // Ø­Ø°Ù Ú©Ø§Ø±Ø¨Ø±
        await connection.query(`
            DELETE FROM Users
            WHERE UserID = ?
        `, [userId]);

        console.log('User Deleted:', user.Username);

        res.redirect('/admin/users');

    } catch (error) {
        console.error('Delete User Error:', error.message);

        res.status(500).send(
            'Ø®Ø·Ø§ Ø¯Ø± Ø­Ø°Ù Ú©Ø§Ø±Ø¨Ø±. Ù…Ù…Ú©Ù† Ø§Ø³Øª Ø§ÛŒÙ† Ú©Ø§Ø±Ø¨Ø± Ø¯Ø± Ø¨Ø®Ø´â€ŒÙ‡Ø§ÛŒ Ø¯ÛŒÚ¯Ø± Ø³Ø§Ù…Ø§Ù†Ù‡ Ø§Ø³ØªÙØ§Ø¯Ù‡ Ø´Ø¯Ù‡ Ø¨Ø§Ø´Ø¯. ' +
            error.message
        );

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});

// =====================================
// ØµÙØ­Ù‡ 404
// =====================================

app.use((req, res) => {
    res.status(404).send('ØµÙØ­Ù‡ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± Ù¾ÛŒØ¯Ø§ Ù†Ø´Ø¯.');
});


// =====================================
// Ø§Ø¬Ø±Ø§ÛŒ Ø³Ø±ÙˆØ±
// =====================================

let httpServer = null;
let isShuttingDown = false;

async function shutdownServer(signal) {
    if (isShuttingDown) return;

    isShuttingDown = true;

    console.log(`\n${signal} received. Shutting down...`);

    try {
        if (httpServer) {
            await new Promise((resolve, reject) => {
                httpServer.close(error => {
                    if (error) reject(error);
                    else resolve();
                });
            });

            console.log('HTTP SERVER CLOSED');
        }

        await sessionStore.close();

        console.log('SQL SESSION POOL CLOSED');
        console.log('SERVER SHUTDOWN COMPLETE');

    } catch (error) {
        console.error('SHUTDOWN ERROR:', error.message);
        process.exitCode = 1;
    }
}

process.on('SIGINT', () => shutdownServer('SIGINT'));
process.on('SIGTERM', () => shutdownServer('SIGTERM'));

async function startServer() {
    let connection;

    try {
        connection = await connectDB();

        await connection.close();
        connection = null;

        httpServer = app.listen(PORT, () => {
            console.log('================================');
            console.log('POST OFFICE SYSTEM');
            console.log(`http://localhost:${PORT}`);
            console.log('Database: Connected');
            console.log('Server Started Successfully!');
            console.log('================================');
        });

    } catch (error) {
        if (connection) await connection.close();

        console.error(
            'Server could not start:',
            error.message
        );
    }
}

startServer();



