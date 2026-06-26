import pymysql
import pymysql.cursors
import config

class Database:
    """
    A helper class for handling raw MySQL queries with PyMySQL.
    Designed to be simple, clean, and prevent SQL injection.
    """
    
    @staticmethod
    def get_connection(use_database=True):
        """
        Creates and returns a connection to the MySQL server.
        """
        return pymysql.connect(
            host=config.DB_HOST,
            user=config.DB_USER,
            password=config.DB_PASSWORD,
            database=config.DB_NAME if use_database else None,
            cursorclass=pymysql.cursors.DictCursor,
            charset='utf8mb4'
        )

    @classmethod
    def query(cls, sql, args=(), one=False):
        """
        Executes a SELECT query and returns the results.
        If one=True, returns the first dictionary row or None.
        Otherwise, returns a list of dictionary rows.
        """
        conn = cls.get_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(sql, args)
                result = cursor.fetchall()
                if one:
                    return result[0] if result else None
                return result
        finally:
            conn.close()

    @classmethod
    def execute(cls, sql, args=()):
        """
        Executes an INSERT, UPDATE, or DELETE query.
        Returns the last inserted ID (if any) or the number of affected rows.
        """
        conn = cls.get_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(sql, args)
                conn.commit()
                # If there's an auto-increment ID generated, return it
                if cursor.lastrowid:
                    return cursor.lastrowid
                return cursor.rowcount
        except Exception as e:
            conn.rollback()
            raise e
        finally:
            conn.close()
