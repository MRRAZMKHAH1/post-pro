const { connectDB } = require('./config/database');

(async () => {
    let db;

    try {
        db = await connectDB();

        await db.query(`
            IF OBJECT_ID('dbo.UserPermissions', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.UserPermissions (
                    PermissionID INT IDENTITY(1,1) PRIMARY KEY,
                    UserID INT NOT NULL UNIQUE,
                    CanViewShipments BIT NOT NULL DEFAULT 0,
                    CanCreateShipments BIT NOT NULL DEFAULT 0,
                    CanEditShipments BIT NOT NULL DEFAULT 0,
                    CanDeleteShipments BIT NOT NULL DEFAULT 0,
                    CanManageCustomers BIT NOT NULL DEFAULT 0,
                    CanManageBranches BIT NOT NULL DEFAULT 0,
                    CanManageServices BIT NOT NULL DEFAULT 0,
                    CanViewReports BIT NOT NULL DEFAULT 0,
                    CONSTRAINT FK_UserPermissions_Users
                        FOREIGN KEY (UserID)
                        REFERENCES dbo.Users(UserID)
                        ON DELETE CASCADE
                );
            END
        `);

        console.log('UserPermissions table is ready!');
    } catch (error) {
        console.error(error.message);
    } finally {
        if (db) await db.close();
    }
})();
