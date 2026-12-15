const session = require('express-session');
const odbc = require('odbc');

const connectionString =
    'Driver={ODBC Driver 18 for SQL Server};' +
    'Server=localhost;' +
    'Database=PostOfficeDB;' +
    'Trusted_Connection=Yes;' +
    'TrustServerCertificate=Yes;';

class OdbcSessionStore extends session.Store {
    constructor(options = {}) {
        super();

        this.connectionString = options.connectionString || connectionString;
        this.ttl = options.ttl || 8 * 60 * 60 * 1000;
        this.connectionPromise = null;
    }

    async getConnection() {
        if (!this.connectionPromise) {
            this.connectionPromise = odbc.connect(this.connectionString)
                .catch(error => {
                    this.connectionPromise = null;
                    throw error;
                });
        }

        return this.connectionPromise;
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
        const connection = await this.getConnection();

        const result = await connection.query(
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

        const correctedSession = Buffer
            .from(rawSession, 'latin1')
            .toString('utf8');

        return JSON.parse(correctedSession);
    }

    set(sid, sessionData, callback) {
        this.setSession(sid, sessionData)
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async setSession(sid, sessionData) {
        const connection = await this.getConnection();

        const serialized = JSON.stringify(sessionData);
        const expiresText = this.getExpiry(sessionData);
        const chunks = this.splitIntoChunks(serialized);
        const sessionExpression = this.buildSessionExpression(chunks);

        // First check whether this session already exists.
        const existing = await connection.query(
            `SELECT sid
             FROM dbo.sessions
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [sid]
        );

        if (existing.length) {
            // Update an existing session.
            await connection.query(
                `UPDATE dbo.sessions
                 SET session = ${sessionExpression},
                     expires = CONVERT(DATETIME2, ?)
                 WHERE sid = CAST(? AS NVARCHAR(255))`,
                [...chunks, expiresText, sid]
            );
        } else {
            // Insert a new session.
            await connection.query(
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
        const connection = await this.getConnection();

        await connection.query(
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
        const connection = await this.getConnection();
        const expiresText = this.getExpiry(sessionData);

        await connection.query(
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
        const connection = await this.getConnection();

        await connection.query(
            'DELETE FROM dbo.sessions'
        );
    }
}

module.exports = OdbcSessionStore;





