import os
import sys
import pymysql

# Ensure parent directory is in path for config imports
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import config
from database.db import Database

def run_migrations():
    print("Running database migrations for updates...")
    conn = Database.get_connection(use_database=True)
    try:
        with conn.cursor() as cursor:
            # 1. Check seat_id in assets
            cursor.execute("SHOW COLUMNS FROM assets LIKE 'seat_id'")
            has_seat_id = cursor.fetchone()
            if not has_seat_id:
                print("Adding 'seat_id' column to 'assets' table...")
                cursor.execute("""
                    ALTER TABLE assets 
                    ADD COLUMN seat_id INT NULL,
                    ADD FOREIGN KEY (seat_id) REFERENCES seats(id) ON DELETE SET NULL
                """)
                print("[OK] 'seat_id' column added with foreign key.")
            else:
                print("[OK] 'seat_id' column already exists in 'assets'.")

            # 2. Check x in parking_slots (as proxy for coordinates)
            cursor.execute("SHOW COLUMNS FROM parking_slots LIKE 'x'")
            has_coords = cursor.fetchone()
            if not has_coords:
                print("Adding layout coordinate columns (x, y, width, height) to 'parking_slots'...")
                cursor.execute("""
                    ALTER TABLE parking_slots 
                    ADD COLUMN x INT NOT NULL DEFAULT 100,
                    ADD COLUMN y INT NOT NULL DEFAULT 100,
                    ADD COLUMN width INT DEFAULT 60,
                    ADD COLUMN height INT DEFAULT 100
                """)
                print("[OK] Layout coordinate columns added to 'parking_slots'.")
            else:
                print("[OK] Coordinate columns already exist in 'parking_slots'.")

            conn.commit()
            print("Database migration finished successfully.")
    except Exception as e:
        print("[FAIL] Error during database migration: {}".format(e))
        conn.rollback()
    finally:
        conn.close()

if __name__ == "__main__":
    run_migrations()
