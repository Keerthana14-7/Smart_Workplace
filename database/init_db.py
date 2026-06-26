import os
import pymysql
from werkzeug.security import generate_password_hash
import sys

# Ensure parent directory is in path for imports
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import config
from database.db import Database

def run_init():
    print("Connecting to MySQL server at {}...".format(config.DB_HOST))
    
    # 1. Create database if it doesn't exist
    conn = Database.get_connection(use_database=False)
    try:
        with conn.cursor() as cursor:
            cursor.execute("CREATE DATABASE IF NOT EXISTS {}".format(config.DB_NAME))
            print("Database '{}' verified/created successfully.".format(config.DB_NAME))
    finally:
        conn.close()

    # 2. Run schema.sql to create tables
    schema_path = os.path.join(os.path.dirname(__file__), 'schema.sql')
    print("Reading schema definition from {}...".format(schema_path))
    with open(schema_path, 'r') as f:
        schema_sql = f.read()

    # Split schema statements by semicolon and run them one by one
    statements = schema_sql.split(';')
    conn = Database.get_connection(use_database=True)
    try:
        with conn.cursor() as cursor:
            for stmt in statements:
                stmt_stripped = stmt.strip()
                if stmt_stripped:
                    cursor.execute(stmt_stripped)
            conn.commit()
        print("All database tables created successfully.")
    except Exception as e:
        print("Error creating tables: {}".format(e))
        conn.rollback()
        return
    finally:
        conn.close()

    # 3. Seed users
    print("Seeding initial user roles...")
    users_to_seed = [
        ('admin', 'admin123', 'admin@workplace.com', 'admin'),
        ('employee', 'employee123', 'employee@workplace.com', 'employee'),
        ('security', 'security123', 'security@workplace.com', 'security')
    ]
    
    for username, raw_password, email, role in users_to_seed:
        hashed_password = generate_password_hash(raw_password)
        try:
            Database.execute(
                "INSERT INTO users (username, password, email, role) VALUES (%s, %s, %s, %s)",
                (username, hashed_password, email, role)
            )
            print("Seeded user: {} ({})".format(username, role))
        except pymysql.err.IntegrityError:
            print("User {} already exists. Skipping seeding.".format(username))

    # 4. Seed initial layout elements
    print("Seeding default seats...")
    seats_to_seed = [
        ('Seat 1', 'available', 150, 150),
        ('Seat 2', 'available', 250, 150),
        ('Seat 3', 'available', 350, 150),
        ('Seat 4', 'available', 150, 250),
        ('Seat 5', 'reserved', 250, 250),
    ]
    for name, status, x, y in seats_to_seed:
        try:
            Database.execute(
                "INSERT INTO seats (name, status, x, y, width, height) VALUES (%s, %s, %s, %s, 40, 40)",
                (name, status, x, y)
            )
        except Exception as e:
            print("Error seeding seat: {}".format(e))

    print("Seeding default meeting rooms...")
    rooms_to_seed = [
        ('Conference Room Alpha', 10, 500, 100, 120, 100),
        ('Huddle Room Beta', 4, 500, 250, 100, 80),
    ]
    for name, cap, x, y, w, h in rooms_to_seed:
        try:
            Database.execute(
                "INSERT INTO meeting_rooms (name, capacity, x, y, width, height) VALUES (%s, %s, %s, %s, %s, %s)",
                (name, cap, x, y, w, h)
            )
        except Exception as e:
            print("Error seeding room: {}".format(e))

    # 5. Seed Assets
    print("Seeding asset inventory...")
    assets_to_seed = [
        ('SN-LAP-1001', 'laptop', 'ThinkPad L14', 'available', 1), # Seat 1
        ('SN-LAP-1002', 'laptop', 'MacBook Pro 14', 'available', None),
        ('SN-MON-2001', 'monitor', 'Dell UltraSharp 27"', 'available', 1), # Seat 1
        ('SN-MON-2002', 'monitor', 'LG UltraFine 32"', 'available', 2), # Seat 2
        ('SN-KBD-3001', 'keyboard', 'Logitech MX Keys', 'available', None),
        ('SN-MSE-4001', 'mouse', 'Logitech MX Master 3S', 'available', None),
        ('SN-PRN-5001', 'printer', 'HP LaserJet Pro', 'available', None),
    ]
    for sn, atype, model, status, seat_id in assets_to_seed:
        try:
            Database.execute(
                "INSERT INTO assets (serial_number, type, model, status, seat_id) VALUES (%s, %s, %s, %s, %s)",
                (sn, atype, model, status, seat_id)
            )
        except pymysql.err.IntegrityError:
            pass

    # 6. Seed Parking Slots
    print("Seeding parking slots...")
    slots_to_seed = [
        ('P-CAR-01', 'car', 100, 100, 60, 120),
        ('P-CAR-02', 'car', 180, 100, 60, 120),
        ('P-CAR-03', 'car', 260, 100, 60, 120),
        ('P-BIKE-01', 'bike', 400, 100, 40, 80),
        ('P-BIKE-02', 'bike', 460, 100, 40, 80),
        ('P-BIKE-03', 'bike', 520, 100, 40, 80),
    ]
    for slot_number, type, x, y, width, height in slots_to_seed:
        try:
            Database.execute(
                "INSERT INTO parking_slots (slot_number, type, status, x, y, width, height) VALUES (%s, %s, 'available', %s, %s, %s, %s)",
                (slot_number, type, x, y, width, height)
            )
        except pymysql.err.IntegrityError:
            pass

    print("\nDatabase initialization complete! You can now log in using:")
    print("  - Admin: admin / admin123")
    print("  - Employee: employee / employee123")
    print("  - Security: security / security123")

if __name__ == "__main__":
    run_init()
