-- Database Schema for Smart Workplace Management System
-- Enable foreign key checks
SET FOREIGN_KEY_CHECKS = 0;

-- Drop tables if they exist to start fresh
DROP TABLE IF EXISTS visitors;
DROP TABLE IF EXISTS parking_bookings;
DROP TABLE IF EXISTS parking_slots;
DROP TABLE IF EXISTS asset_assignments;
DROP TABLE IF EXISTS assets;
DROP TABLE IF EXISTS meeting_bookings;
DROP TABLE IF EXISTS meeting_rooms;
DROP TABLE IF EXISTS seat_bookings;
DROP TABLE IF EXISTS seats;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

-- 1. Users Table (Stores Auth & Roles)
CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL, -- Will store hashed password
    email VARCHAR(100) UNIQUE NOT NULL,
    role ENUM('admin', 'employee', 'security') NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Seats Table (Used for floor layout canvas coordinates)
CREATE TABLE seats (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    status ENUM('available', 'booked', 'reserved') DEFAULT 'available',
    x INT NOT NULL, -- X position on canvas
    y INT NOT NULL, -- Y position on canvas
    width INT DEFAULT 40,
    height INT DEFAULT 40,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Seat Bookings Table
CREATE TABLE seat_bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    seat_id INT NOT NULL,
    user_id INT NOT NULL,
    booking_date DATE NOT NULL,
    status ENUM('active', 'cancelled') DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (seat_id) REFERENCES seats(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_date_seat (booking_date, seat_id)
) ENGINE=InnoDB;

-- 4. Meeting Rooms Table (Used for floor layout canvas coordinates)
CREATE TABLE meeting_rooms (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    capacity INT NOT NULL,
    x INT NOT NULL, -- X position on canvas
    y INT NOT NULL, -- Y position on canvas
    width INT DEFAULT 80,
    height INT DEFAULT 80,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 5. Meeting Bookings Table (Includes start/end time overlap protection)
CREATE TABLE meeting_bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    room_id INT NOT NULL,
    user_id INT NOT NULL,
    booking_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    purpose VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (room_id) REFERENCES meeting_rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_room_datetime (room_id, booking_date, start_time, end_time)
) ENGINE=InnoDB;

-- 6. Assets Table
CREATE TABLE assets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    serial_number VARCHAR(100) UNIQUE NOT NULL,
    type ENUM('laptop', 'desktop', 'monitor', 'keyboard', 'mouse', 'printer') NOT NULL,
    model VARCHAR(100) NOT NULL,
    status ENUM('available', 'assigned', 'maintenance') DEFAULT 'available',
    seat_id INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (seat_id) REFERENCES seats(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 7. Asset Assignments Table (Maintains history of check-outs and returns)
CREATE TABLE asset_assignments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    asset_id INT NOT NULL,
    user_id INT NOT NULL,
    assigned_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    returned_date TIMESTAMP NULL DEFAULT NULL,
    notes TEXT,
    FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 8. Parking Slots Table
CREATE TABLE parking_slots (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slot_number VARCHAR(50) UNIQUE NOT NULL,
    type ENUM('car', 'bike') NOT NULL,
    status ENUM('available', 'booked') DEFAULT 'available',
    x INT NOT NULL DEFAULT 100,
    y INT NOT NULL DEFAULT 100,
    width INT DEFAULT 60,
    height INT DEFAULT 100,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 9. Parking Bookings Table
CREATE TABLE parking_bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slot_id INT NOT NULL,
    user_id INT NOT NULL,
    booking_date DATE NOT NULL,
    status ENUM('active', 'cancelled') DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (slot_id) REFERENCES parking_slots(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_slot_date (slot_id, booking_date)
) ENGINE=InnoDB;

-- 10. Visitors Table (QR code based check-in and dashboard checkout flow)
CREATE TABLE visitors (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    mobile VARCHAR(20) NOT NULL,
    email VARCHAR(100) NOT NULL,
    company VARCHAR(100) NOT NULL,
    purpose VARCHAR(255) NOT NULL,
    host_employee_id INT NOT NULL,
    checkin_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    checkout_time TIMESTAMP NULL DEFAULT NULL,
    status ENUM('Inside', 'Checked Out') DEFAULT 'Inside',
    FOREIGN KEY (host_employee_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
