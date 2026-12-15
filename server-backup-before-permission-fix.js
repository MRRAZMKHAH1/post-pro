require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { connectDB } = require('./config/database');

const app = express();
const PORT = 3000;
const session = require('express-session');
// =====================================
// تنظیمات اصلی
// =====================================

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public'));

// Session Configuration
if (!process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET is missing from .env file');
}

app.use(session({
    name: 'postoffice.sid',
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
// تبدیل متن به Unicode برای SQL Server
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
        return res.redirect('/admin');
    }

    res.render('login', { error: null });
});

// Login Handler
app.post('/login', async (req, res) => {
    const username = String(req.body.username || '').trim().slice(0, 50);
    const password = String(req.body.password || '');

    if (!username || !password) {
        return res.status(400).render('login', {
            error: 'نام کاربری و رمز عبور را وارد کنید.'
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
            error: 'خطا در ارتباط با سامانه. دوباره تلاش کنید.'
        });

    } finally {
        if (connection) {
            await connection.close();
        }
    }

    if (!authenticatedUser) {
        return res.status(401).render('login', {
            error: 'نام کاربری یا رمز عبور اشتباه است.'
        });
    }

    const returnTo = req.session.returnTo;

    req.session.regenerate((error) => {
        if (error) {
            console.error('Session Regenerate Error:', error);
            return res.status(500).send('خطا در ایجاد نشست کاربری.');
        }

        req.session.user = authenticatedUser;

        req.session.save((error) => {
            if (error) {
                console.error('Session Save Error:', error);
                return res.status(500).send('خطا در ذخیره نشست کاربری.');
            }

            const destination =
                typeof returnTo === 'string' &&
                returnTo.startsWith('/admin') &&
                !returnTo.startsWith('//')
                    ? returnTo
                    : '/admin';

            res.redirect(destination);
        });
    });
});

// Logout Handler
app.post('/logout', (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error('Logout Error:', error);
            return res.status(500).send('خطا در خروج از سامانه.');
        }

        res.clearCookie('postoffice.sid');
        res.redirect('/login');
    });
});

// =====================================
// Authentication Middleware
// =====================================

function requireLogin(req, res, next) {
    if (!req.session.user) {
        req.session.returnTo = req.originalUrl;
        return res.redirect('/login');
    }

    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.user) {
        return res.redirect('/login');
    }

    if (req.session.user.role !== 'admin') {
        return res.status(403).send('شما اجازه دسترسی به این بخش را ندارید.');
    }

    next();
}

async function requireEmployeePermissions(req, res, next) {
    try {
        // مدیر دسترسی کامل دارد
        if (req.session.user.role === 'admin') {
            return next();
        }

        const path = req.path;
        const method = req.method;

        // مسیرهای مدیریت کاربران و تنظیمات فقط مخصوص مدیر هستند
        if (
            path.startsWith('/users') ||
            path.startsWith('/permissions') ||
            path.startsWith('/manager')
        ) {
            return res.status(403).send('Access denied.');
        }

        // تعیین مجوز موردنیاز برای هر مسیر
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

        // مسیر ناشناخته به صورت پیش‌فرض ممنوع است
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

            if (!result.length || result[0].Allowed !== true && result[0].Allowed !== 1) {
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
// صفحه اصلی
// =====================================

app.get('/', (req, res) => {
    res.render('home');
});

// =====================================
// فهرست مرسولات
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
        res.status(500).send('خطا در دریافت مرسولات');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// پنل مدیریت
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

       res.render('admin', {
    shipments: result,
    search,
    currentUser: req.session.user
});
    } catch (error) {
        console.error('Admin Error:', error);
        res.status(500).send('خطا در دریافت اطلاعات پنل مدیریت');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// نمایش فرم ثبت مرسوله جدید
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
        res.status(500).send('خطا در دریافت اطلاعات فرم ثبت مرسوله');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// ثبت مرسوله جدید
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
            return res.status(400).send('اطلاعات واردشده معتبر نیستند.');
        }

        const origin = originAddress.trim();
        const destination = destinationAddress.trim();

        if (origin.length > 500 || destination.length > 500) {
            return res.status(400).send('آدرس واردشده بیش از حد طولانی است.');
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
                'مشتری، شعبه یا سرویس انتخاب‌شده معتبر نیست.'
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

        const status = 'ثبت اولیه';
        const description = 'مرسوله با موفقیت در سامانه ثبت شد.';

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
                throw new Error('شناسه مرسوله ثبت‌شده پیدا نشد.');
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
        res.status(500).send('خطا در ثبت مرسوله جدید: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// تغییر وضعیت مرسوله
// =====================================

app.post('/admin/shipments/:id/status', async (req, res) => {
    let connection;

    try {
        const shipmentID = Number(req.params.id);
        const newStatus = req.body.status;

        const allowedStatuses = [
            'ثبت اولیه',
            'دریافت از فرستنده',
            'ورود به مرکز تجزیه',
            'ارسال به مقصد',
            'تحویل به مأمور توزیع',
            'تحویل شده'
        ];

        if (
            !Number.isInteger(shipmentID) ||
            shipmentID <= 0 ||
            !allowedStatuses.includes(newStatus)
        ) {
            return res.status(400).send(
                'اطلاعات تغییر وضعیت معتبر نیست.'
            );
        }

        connection = await connectDB();

        const shipmentResult = await connection.query(`
            SELECT ShipmentID, Status
            FROM Shipments
            WHERE ShipmentID = ?
        `, [shipmentID]);

        if (shipmentResult.length === 0) {
            return res.status(404).send('مرسوله مورد نظر پیدا نشد.');
        }

        const oldStatus = shipmentResult[0].Status;

        if (oldStatus === newStatus) {
            return res.redirect('/admin');
        }

        const description =
            `وضعیت مرسوله از «${oldStatus}» به «${newStatus}» تغییر کرد.`;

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
        res.status(500).send('خطا در تغییر وضعیت مرسوله.');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// نمایش فرم ویرایش مرسوله
// =====================================

app.get('/admin/shipments/:id/edit', async (req, res) => {
    let connection;

    try {
        const shipmentID = Number(req.params.id);

        if (!Number.isInteger(shipmentID) || shipmentID <= 0) {
            return res.status(400).send('شناسه مرسوله معتبر نیست.');
        }

        connection = await connectDB();

        const shipmentResult = await connection.query(`
            SELECT *
            FROM Shipments
            WHERE ShipmentID = ?
        `, [shipmentID]);

        if (shipmentResult.length === 0) {
            return res.status(404).send('مرسوله پیدا نشد.');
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
        res.status(500).send('خطا در نمایش صفحه ویرایش مرسوله.');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// ذخیره ویرایش مرسوله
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
            return res.status(400).send('اطلاعات ویرایش معتبر نیستند.');
        }

        const origin = originAddress.trim();
        const destination = destinationAddress.trim();

        if (origin.length > 500 || destination.length > 500) {
            return res.status(400).send('آدرس واردشده بیش از حد طولانی است.');
        }

        connection = await connectDB();

        // بررسی وجود مرسوله

        const existing = await connection.query(
            'SELECT ShipmentID FROM Shipments WHERE ShipmentID = ?',
            [shipmentID]
        );

        if (existing.length === 0) {
            return res.status(404).send('مرسوله مورد نظر پیدا نشد.');
        }

        // بررسی وجود مشتری‌ها، شعبه و سرویس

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
                'مشتری، شعبه یا سرویس انتخاب‌شده معتبر نیست.'
            );
        }

        // ذخیره اطلاعات ویرایش‌شده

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
        res.status(500).send('خطا در ذخیره ویرایش مرسوله.');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// حذف مرسوله و تاریخچه آن
// =====================================

app.post('/admin/shipments/:id/delete', async (req, res) => {
    let connection;

    try {
        const shipmentID = Number(req.params.id);

        if (!Number.isInteger(shipmentID) || shipmentID <= 0) {
            return res.status(400).send('شناسه مرسوله معتبر نیست.');
        }

        connection = await connectDB();

        const existing = await connection.query(
            'SELECT ShipmentID FROM Shipments WHERE ShipmentID = ?',
            [shipmentID]
        );

        if (existing.length === 0) {
            return res.status(404).send('مرسوله مورد نظر پیدا نشد.');
        }

        await connection.query('BEGIN TRANSACTION');

        try {
            // ابتدا حذف تاریخچه برای رعایت ارتباط جداول

            await connection.query(
                'DELETE FROM ShipmentHistory WHERE ShipmentID = ?',
                [shipmentID]
            );

            // سپس حذف خود مرسوله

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
        res.status(500).send('خطا در حذف مرسوله.');

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// رهگیری مرسوله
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
                'لطفاً کد رهگیری را وارد کنید.'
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
                'مرسوله‌ای با این کد رهگیری پیدا نشد.'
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
            'خطا در دریافت اطلاعات رهگیری مرسوله'
        );

    } finally {
        if (connection) await connection.close();
    }
});

// =====================================
// CUSTOMER MANAGEMENT
// =====================================

// نمایش فهرست مشتریان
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
        res.status(500).send('خطا در دریافت اطلاعات مشتریان');

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});


// =====================================
// نمایش فرم ثبت مشتری جدید
// =====================================

app.get('/admin/customers/new', (req, res) => {
    res.render('new-customer');
});


// =====================================
// ذخیره مشتری جدید در دیتابیس
// =====================================

app.post('/admin/customers/new', async (req, res) => {
    let connection;

    try {
        const fullName = String(req.body.fullName || '').trim();
        const nationalCode = String(req.body.nationalCode || '').trim();
        const phone = String(req.body.phone || '').trim();
        const address = String(req.body.address || '').trim();

        // اعتبارسنجی اطلاعات
        if (!fullName || !phone) {
            return res.status(400).send(
                'نام مشتری و شماره تلفن الزامی هستند.'
            );
        }

        if (
            fullName.length > 150 ||
            phone.length > 20 ||
            address.length > 500
        ) {
            return res.status(400).send(
                'طول یکی از اطلاعات واردشده بیش از حد مجاز است.'
            );
        }

        if (
            nationalCode &&
            !/^\d{10}$/.test(nationalCode)
        ) {
            return res.status(400).send(
                'کد ملی باید دقیقاً ۱۰ رقم باشد.'
            );
        }

        connection = await connectDB();

        // بررسی تکراری نبودن کد ملی
        if (nationalCode) {
            const duplicate = await connection.query(
                `SELECT CustomerID
                 FROM Customers
                 WHERE NationalCode = ?`,
                [nationalCode]
            );

            if (duplicate.length > 0) {
                return res.status(400).send(
                    'این کد ملی قبلاً ثبت شده است.'
                );
            }
        }

        // ثبت مشتری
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
            'خطا در ثبت مشتری: ' + error.message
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

// نمایش فرم ویرایش مشتری
app.get('/admin/customers/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه مشتری نامعتبر است.');
        }

        connection = await connectDB();

        const result = await connection.query(
            `SELECT CustomerID, FullName, NationalCode, Phone, Address
             FROM Customers
             WHERE CustomerID = ?`,
            [id]
        );

        if (result.length === 0) {
            return res.status(404).send('مشتری پیدا نشد.');
        }

        res.render('edit-customer', {
            customer: result[0]
        });

    } catch (error) {
        console.error('Edit Customer Page Error:', error.message);
        res.status(500).send('خطا در دریافت اطلاعات مشتری.');

    } finally {
        if (connection) await connection.close();
    }
});

// ذخیره تغییرات مشتری
app.post('/admin/customers/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);
        const fullName = String(req.body.fullName || '').trim();
        const nationalCode = String(req.body.nationalCode || '').trim();
        const phone = String(req.body.phone || '').trim();
        const address = String(req.body.address || '').trim();

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه مشتری نامعتبر است.');
        }

        if (!fullName || !phone) {
            return res.status(400).send('نام و شماره تلفن الزامی هستند.');
        }

        if (
            fullName.length > 150 ||
            phone.length > 20 ||
            address.length > 500
        ) {
            return res.status(400).send('طول اطلاعات واردشده بیش از حد مجاز است.');
        }

        if (nationalCode && !/^\d{10}$/.test(nationalCode)) {
            return res.status(400).send('کد ملی باید دقیقاً ۱۰ رقم باشد.');
        }

        connection = await connectDB();

        const existing = await connection.query(
            `SELECT CustomerID FROM Customers WHERE CustomerID = ?`,
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).send('مشتری پیدا نشد.');
        }

        if (nationalCode) {
            const duplicate = await connection.query(
                `SELECT CustomerID
                 FROM Customers
                 WHERE NationalCode = ? AND CustomerID <> ?`,
                [nationalCode, id]
            );

            if (duplicate.length > 0) {
                return res.status(400).send('این کد ملی برای مشتری دیگری ثبت شده است.');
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
        res.status(500).send('خطا در ویرایش مشتری: ' + error.message);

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
            return res.status(400).send('شناسه مشتری نامعتبر است.');
        }

        connection = await connectDB();

        // بررسی وجود مشتری
        const customer = await connection.query(
            `SELECT CustomerID FROM Customers WHERE CustomerID = ?`,
            [id]
        );

        if (customer.length === 0) {
            return res.status(404).send('مشتری پیدا نشد.');
        }

        // بررسی ارتباط مشتری با مرسولات
        const shipments = await connection.query(
            `SELECT COUNT(*) AS Total
             FROM Shipments
             WHERE SenderID = ? OR ReceiverID = ?`,
            [id, id]
        );

        if (Number(shipments[0].Total) > 0) {
            return res.status(400).send(
                'این مشتری دارای مرسوله ثبت‌شده است و امکان حذف او وجود ندارد.'
            );
        }

        // حذف مشتری
        await connection.query(
            `DELETE FROM Customers WHERE CustomerID = ?`,
            [id]
        );

        console.log('Customer Deleted:', id);

        res.redirect('/admin/customers');

    } catch (error) {
        console.error('Delete Customer Error:', error.message);
        res.status(500).send('خطا در حذف مشتری: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// =====================================
// BRANCH MANAGEMENT
// =====================================

// نمایش فهرست شعب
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
        res.status(500).send('خطا در دریافت فهرست شعب');

    } finally {
        if (connection) await connection.close();
    }
});


// نمایش فرم ثبت شعبه جدید
app.get('/admin/branches/new', (req, res) => {
    res.render('new-branch');
});


// نمایش جزئیات شعبه
app.get('/admin/branches/:id', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه شعبه نامعتبر است.');
        }

        connection = await connectDB();

        const result = await connection.query(
            `SELECT BranchID, BranchName, City, Address, Phone
             FROM Branches
             WHERE BranchID = ?`,
            [id]
        );

        if (result.length === 0) {
            return res.status(404).send('شعبه پیدا نشد.');
        }

        res.render('branch-details', {
            branch: result[0]
        });

    } catch (error) {
        console.error('Branch Details Error:', error.message);
        res.status(500).send('خطا در دریافت جزئیات شعبه');

    } finally {
        if (connection) await connection.close();
    }
});


// ثبت شعبه جدید در دیتابیس
app.post('/admin/branches/new', async (req, res) => {
    let connection;

    try {
        const branchName = String(req.body.branchName || '').trim();
        const city = String(req.body.city || '').trim();
        const address = String(req.body.address || '').trim();
        const phone = String(req.body.phone || '').trim();

        if (!branchName || !city) {
            return res.status(400).send('نام شعبه و شهر الزامی هستند.');
        }

        if (
            branchName.length > 150 ||
            city.length > 100 ||
            address.length > 500 ||
            phone.length > 20
        ) {
            return res.status(400).send('طول اطلاعات واردشده بیش از حد مجاز است.');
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
        res.status(500).send('خطا در ثبت شعبه: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// =====================================
// EDIT BRANCH
// =====================================

// نمایش فرم ویرایش شعبه
app.get('/admin/branches/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه شعبه نامعتبر است.');
        }

        connection = await connectDB();

        const result = await connection.query(
            `SELECT BranchID, BranchName, City, Address, Phone
             FROM Branches
             WHERE BranchID = ?`,
            [id]
        );

        if (result.length === 0) {
            return res.status(404).send('شعبه پیدا نشد.');
        }

        res.render('edit-branch', {
            branch: result[0]
        });

    } catch (error) {
        console.error('Edit Branch Page Error:', error.message);
        res.status(500).send('خطا در دریافت اطلاعات شعبه.');

    } finally {
        if (connection) await connection.close();
    }
});


// ذخیره تغییرات شعبه
app.post('/admin/branches/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);
        const branchName = String(req.body.branchName || '').trim();
        const city = String(req.body.city || '').trim();
        const address = String(req.body.address || '').trim();
        const phone = String(req.body.phone || '').trim();

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه شعبه نامعتبر است.');
        }

        if (!branchName || !city) {
            return res.status(400).send('نام شعبه و شهر الزامی هستند.');
        }

        if (
            branchName.length > 150 ||
            city.length > 100 ||
            address.length > 500 ||
            phone.length > 20
        ) {
            return res.status(400).send('طول اطلاعات واردشده بیش از حد مجاز است.');
        }

        connection = await connectDB();

        const existing = await connection.query(
            `SELECT BranchID FROM Branches WHERE BranchID = ?`,
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).send('شعبه پیدا نشد.');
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
        res.status(500).send('خطا در ویرایش شعبه: ' + error.message);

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
            return res.status(400).send('شناسه شعبه نامعتبر است.');
        }

        connection = await connectDB();

        // بررسی وجود شعبه
        const branch = await connection.query(
            `SELECT BranchID FROM Branches WHERE BranchID = ?`,
            [id]
        );

        if (branch.length === 0) {
            return res.status(404).send('شعبه پیدا نشد.');
        }

        // بررسی مرسولات وابسته به شعبه
        const shipments = await connection.query(
            `SELECT COUNT(*) AS Total
             FROM Shipments
             WHERE BranchID = ?`,
            [id]
        );

        if (Number(shipments[0].Total) > 0) {
            return res.status(400).send(
                'این شعبه دارای مرسوله ثبت‌شده است و امکان حذف آن وجود ندارد.'
            );
        }

        // حذف شعبه
        await connection.query(
            `DELETE FROM Branches WHERE BranchID = ?`,
            [id]
        );

        console.log('Branch Deleted:', id);

        res.redirect('/admin/branches');

    } catch (error) {
        console.error('Delete Branch Error:', error.message);
        res.status(500).send('خطا در حذف شعبه: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// =====================================
// SERVICE MANAGEMENT
// =====================================

// نمایش فهرست خدمات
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
        res.status(500).send('خطا در دریافت فهرست خدمات');

    } finally {
        if (connection) await connection.close();
    }
});


// نمایش فرم ثبت خدمت جدید
app.get('/admin/services/new', (req, res) => {
    res.render('new-service');
});


// ثبت خدمت جدید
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
            return res.status(400).send('اطلاعات خدمت معتبر نیستند.');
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
        res.status(500).send('خطا در ثبت خدمت: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// نمایش جزئیات خدمت
app.get('/admin/services/:id', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه خدمت نامعتبر است.');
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
            return res.status(404).send('خدمت مورد نظر پیدا نشد.');
        }

        res.render('service-details', {
            service: result[0]
        });

    } catch (error) {
        console.error('Service Details Error:', error);
        res.status(500).send('خطا در دریافت جزئیات خدمت');

    } finally {
        if (connection) await connection.close();
    }
});


// نمایش فرم ویرایش خدمت
app.get('/admin/services/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه خدمت نامعتبر است.');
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
            return res.status(404).send('خدمت پیدا نشد.');
        }

        res.render('edit-service', {
            service: result[0]
        });

    } catch (error) {
        console.error('Edit Service Page Error:', error);
        res.status(500).send('خطا در نمایش صفحه ویرایش خدمت');

    } finally {
        if (connection) await connection.close();
    }
});


// ذخیره تغییرات خدمت
app.post('/admin/services/:id/edit', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);
        const serviceName = String(req.body.serviceName || '').trim();
        const description = String(req.body.description || '').trim();
        const basePrice = Number(req.body.basePrice);
        const activeValue = String(req.body.isActive);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه خدمت نامعتبر است.');
        }

        if (
            !serviceName ||
            serviceName.length > 150 ||
            !Number.isFinite(basePrice) ||
            basePrice < 0 ||
            description.length > 1000 ||
            !['0', '1'].includes(activeValue)
        ) {
            return res.status(400).send('اطلاعات ویرایش خدمت معتبر نیستند.');
        }

        const isActive = Number(activeValue);

        connection = await connectDB();

        const existing = await connection.query(
            'SELECT ServiceID FROM Services WHERE ServiceID = ?',
            [id]
        );

        if (existing.length === 0) {
            return res.status(404).send('خدمت پیدا نشد.');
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
        res.status(500).send('خطا در ویرایش خدمت: ' + error.message);

    } finally {
        if (connection) await connection.close();
    }
});


// حذف خدمت
app.post('/admin/services/:id/delete', async (req, res) => {
    let connection;

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).send('شناسه خدمت نامعتبر است.');
        }

        connection = await connectDB();

        const service = await connection.query(
            'SELECT ServiceID FROM Services WHERE ServiceID = ?',
            [id]
        );

        if (service.length === 0) {
            return res.status(404).send('خدمت پیدا نشد.');
        }

        // بررسی استفاده از خدمت در مرسولات
        const shipments = await connection.query(`
            SELECT COUNT(*) AS Total
            FROM Shipments
            WHERE ServiceID = ?
        `, [id]);

        if (Number(shipments[0].Total) > 0) {
            return res.status(400).send(
                'این خدمت برای مرسوله ثبت‌شده استفاده شده است و امکان حذف آن وجود ندارد.'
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
        res.status(500).send('خطا در حذف خدمت: ' + error.message);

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

// نمایش فهرست کاربران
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
            'خطا در دریافت فهرست کاربران: ' + error.message
        );

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});


// =====================================
// نمایش فرم افزودن کاربر
// =====================================

app.get('/admin/users/new', (req, res) => {
    res.render('new-user');
});


// =====================================
// ثبت کاربر جدید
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
            return res.status(400).send('شناسه کاربر نامعتبر است.');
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
            return res.status(404).send('کاربر مورد نظر پیدا نشد.');
        }

        res.render('edit-user', {
            user: result[0]
        });

    } catch (error) {
        console.error('Edit User Page Error:', error.message);
        res.status(500).send('خطا در نمایش صفحه ویرایش کاربر.');

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});


// =====================================
// ذخیره تغییرات کاربر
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
            return res.status(400).send('شناسه کاربر نامعتبر است.');
        }

        if (!fullName || !username) {
            return res.status(400).send('نام و نام کاربری الزامی هستند.');
        }

        if (fullName.length > 100 || username.length > 50) {
            return res.status(400).send('طول نام یا نام کاربری بیش از حد مجاز است.');
        }

        if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
            return res.status(400).send(
                'نام کاربری باید بین ۳ تا ۵۰ کاراکتر و شامل حروف انگلیسی، عدد یا _ باشد.'
            );
        }

        if (!['admin', 'employee'].includes(role)) {
            return res.status(400).send('نقش انتخاب‌شده معتبر نیست.');
        }

        if (!['0', '1'].includes(activeValue)) {
            return res.status(400).send('وضعیت حساب معتبر نیست.');
        }

        if (password || confirmPassword) {
            if (
                password.length < 8 ||
                Buffer.byteLength(password, 'utf8') > 72
            ) {
                return res.status(400).send(
                    'رمز عبور باید حداقل ۸ کاراکتر و حداکثر ۷۲ بایت باشد.'
                );
            }

            if (password !== confirmPassword) {
                return res.status(400).send(
                    'رمز عبور جدید و تکرار آن یکسان نیستند.'
                );
            }
        }

        connection = await connectDB();

        // بررسی وجود کاربر
        const existingUser = await connection.query(`
            SELECT UserID
            FROM Users
            WHERE UserID = ?
        `, [userId]);

        if (existingUser.length === 0) {
            return res.status(404).send('کاربر مورد نظر پیدا نشد.');
        }

        // بررسی تکراری نبودن نام کاربری
        const duplicate = await connection.query(`
            SELECT UserID
            FROM Users
            WHERE Username = ?
              AND UserID <> ?
        `, [username, userId]);

        if (duplicate.length > 0) {
            return res.status(400).send(
                'این نام کاربری قبلاً برای کاربر دیگری ثبت شده است.'
            );
        }

        const isActive = Number(activeValue);

        // اگر رمز عبور جدید وارد شده باشد، آن را تغییر بده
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
            // در غیر این صورت رمز قبلی حفظ می‌شود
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
        res.status(500).send('خطا در ویرایش اطلاعات کاربر: ' + error.message);

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});


// =====================================
// حذف کاربر
// =====================================

app.post('/admin/users/:id/delete', async (req, res) => {
    let connection;

    try {
        const userId = Number(req.params.id);

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).send('شناسه کاربر نامعتبر است.');
        }

        connection = await connectDB();

        // بررسی وجود کاربر
        const userResult = await connection.query(`
            SELECT UserID, Username, Role
            FROM Users
            WHERE UserID = ?
        `, [userId]);

        if (userResult.length === 0) {
            return res.status(404).send('کاربر مورد نظر پیدا نشد.');
        }

        const user = userResult[0];

        // جلوگیری از حذف آخرین مدیر سامانه
        if (user.Role === 'admin') {
            const admins = await connection.query(`
                SELECT COUNT(*) AS AdminCount
                FROM Users
                WHERE Role = 'admin'
            `);

            const adminCount = Number(admins[0].AdminCount);

            if (adminCount <= 1) {
                return res.status(400).send(
                    'امکان حذف آخرین مدیر سامانه وجود ندارد.'
                );
            }
        }

        // حذف کاربر
        await connection.query(`
            DELETE FROM Users
            WHERE UserID = ?
        `, [userId]);

        console.log('User Deleted:', user.Username);

        res.redirect('/admin/users');

    } catch (error) {
        console.error('Delete User Error:', error.message);

        res.status(500).send(
            'خطا در حذف کاربر. ممکن است این کاربر در بخش‌های دیگر سامانه استفاده شده باشد. ' +
            error.message
        );

    } finally {
        if (connection) {
            await connection.close();
        }
    }
});

// =====================================
// صفحه 404
// =====================================

app.use((req, res) => {
    res.status(404).send('صفحه مورد نظر پیدا نشد.');
});


// =====================================
// اجرای سرور
// =====================================

async function startServer() {
    let connection;

    try {
        connection = await connectDB();

        await connection.close();
        connection = null;

        app.listen(PORT, () => {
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
