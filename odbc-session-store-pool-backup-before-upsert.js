const session = require('express-session');
const odbc = require('odbc');

const connectionString =
    'Driver={ODBC Driver 18 for SQL Server};' +
    'Server=localhost;' +
    'Database=PostOfficeDB;' +
    'Trusted_Connection=Yes;' +
    'TrustServerCertificate=Yes;';

const cp1252 = [
    0x20AC, 0x0081, 0x201A, 0x0192,
    0x201E, 0x2026, 0x2020, 0x2021,
    0x02C6, 0x2030, 0x0160, 0x2039,
    0x0152, 0x008D, 0x017D, 0x008F,
    0x0090, 0x2018, 0x2019, 0x201C,
    0x201D, 0x2022, 0x2013, 0x2014,
    0x02DC, 0x2122, 0x0161, 0x203A,
    0x0153, 0x009D, 0x017E, 0x0178
];

const cp1252ReverseMap = new Map(
    cp1252.map((code, index) => [code, index + 0x80])
);

function decodeOdbcUtf8(value) {
    const bytes = [];

    for (const character of value) {
        const code = character.codePointAt(0);

        if (code <= 0xFF) {
            bytes.push(code);
        } else if (cp1252ReverseMap.has(code)) {
            bytes.push(cp1252ReverseMap.get(code));
        } else {
            throw new Error(
                `Unknown ODBC character: U+${code.toString(16).toUpperCase()}`
            );
        }
    }

    return Buffer.from(bytes).toString('utf8');
}
class OdbcSessionStore extends session.Store {
    constructor(options = {}) {
        super();

        this.connectionString = options.connectionString || connectionString;
        this.ttl = options.ttl || 8 * 60 * 60 * 1000;
        this.poolPromise = null;
    }

    async getPool() {
        if (!this.poolPromise) {
            this.poolPromise = odbc.pool({
                connectionString: this.connectionString,
                initialSize: 1,
                incrementSize: 1,
                maxSize: 10
            }).catch(error => {
                this.poolPromise = null;
                throw error;
            });
        }

        return this.poolPromise;
    }

    async close() {
        if (!this.poolPromise) {
            return;
        }

        const currentPoolPromise = this.poolPromise;
        this.poolPromise = null;

        const pool = await currentPoolPromise;
        await pool.close();
    }

    getExpiry(sessionData) {
        const cookieExpiry = sessionData.cookie && sessionData.cookie.expires;
        const expiry = cookieExpiry
            ? new Date(cookieExpiry)
            : new Date(Date.now() + this.ttl);

        if (Number.isNaN(expiry.getTime())) {
            throw new Error('Invalid session expiration date.');
        }

        return expiry.toISOString().replace('T', ' ').replace('Z', '');
    }

    splitIntoChunks(value) {
        const chunks = [];
        let start = 0;

        while (start < value.length) {
            let end = Math.min(start + 1000, value.length);

            // Avoid splitting a Unicode surrogate pair.
            if (
                end < value.length &&
                value.charCodeAt(end - 1) >= 0xD800 &&
                value.charCodeAt(end - 1) <= 0xDBFF &&
                value.charCodeAt(end) >= 0xDC00 &&
                value.charCodeAt(end) <= 0xDFFF
            ) {
                end--;
            }

            chunks.push(value.slice(start, end));
            start = end;
        }

        if (chunks.length === 0) {
            chunks.push('');
        }

        return chunks;
    }

    buildSessionExpression(chunks) {
        return chunks.map((chunk, index) => {
            if (index === 0) {
                return 'CAST(CAST(? AS NVARCHAR(2000)) AS NVARCHAR(MAX))';
            }

            return 'CAST(? AS NVARCHAR(2000))';
        }).join(' + ');
    }

    get(sid, callback) {
        this.getSession(sid)
            .then(data => callback && callback(null, data))
            .catch(error => callback && callback(error));
    }

    async getSession(sid) {
        const pool = await this.getPool();

        const result = await pool.query(
            `SELECT session
             FROM dbo.sessions
             WHERE sid = CAST(? AS NVARCHAR(255))
               AND expires > SYSUTCDATETIME()`,
            [sid]
        );

        if (!result.length) {
            return null;
        }

        const rawSession = result[0].session;
        const correctedSession = decodeOdbcUtf8(rawSession);

        return JSON.parse(correctedSession);
    }

    set(sid, sessionData, callback) {
        this.setSession(sid, sessionData)
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async setSession(sid, sessionData) {
        const pool = await this.getPool();

        const serialized = JSON.stringify(sessionData);
        const expiresText = this.getExpiry(sessionData);
        const chunks = this.splitIntoChunks(serialized);
        const sessionExpression = this.buildSessionExpression(chunks);

        // First check whether this session already exists.
        const existing = await pool.query(
            `SELECT sid
             FROM dbo.sessions
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [sid]
        );

        if (existing.length) {
            // Update an existing session.
            await pool.query(
                `UPDATE dbo.sessions
                 SET session = ${sessionExpression},
                     expires = CONVERT(DATETIME2, ?)
                 WHERE sid = CAST(? AS NVARCHAR(255))`,
                [...chunks, expiresText, sid]
            );
        } else {
            // Insert a new session.
            await pool.query(
                `INSERT INTO dbo.sessions (sid, session, expires)
                 VALUES (
                     CAST(? AS NVARCHAR(255)),
                     ${sessionExpression},
                     CONVERT(DATETIME2, ?)
                 )`,
                [sid, ...chunks, expiresText]
            );
        }
    }

    destroy(sid, callback) {
        this.destroySession(sid)
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async destroySession(sid) {
        const pool = await this.getPool();

        await pool.query(
            `DELETE FROM dbo.sessions
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [sid]
        );
    }

    touch(sid, sessionData, callback) {
        this.touchSession(sid, sessionData)
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async touchSession(sid, sessionData) {
        const pool = await this.getPool();
        const expiresText = this.getExpiry(sessionData);

        await pool.query(
            `UPDATE dbo.sessions
             SET expires = CONVERT(DATETIME2, ?)
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [expiresText, sid]
        );
    }

    clear(callback) {
        this.clearSessions()
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async clearSessions() {
        const pool = await this.getPool();

        await pool.query(
            'DELETE FROM dbo.sessions'
        );
    }
}

module.exports = OdbcSessionStore;







