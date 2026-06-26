import os
from flask import Flask, render_template, request, jsonify, session, redirect, url_for
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
import config
from database.db import Database
import datetime

app = Flask(__name__)
app.config.from_object(config)

# Ensure the upload folder exists
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

# Helper function to check if a file extension is allowed
def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in config.ALLOWED_EXTENSIONS


# =========================================================================
# MIDDLEWARE & AUTH HELPERS
# =========================================================================
def get_logged_in_user():
    """Returns the logged-in user details from the session or None."""
    return session.get('user')

def require_role(roles):
    """
    Decorator helper to restrict access to specific roles.
    Since decorators inside routes can sometimes complicate Flask view registration,
    we can also run this check directly at the beginning of each route function.
    """
    user = get_logged_in_user()
    if not user:
        return False
    return user['role'] in roles


# =========================================================================
# TEMPLATE VIEW ROUTES
# =========================================================================

@app.route('/')
def index():
    """
    Root route: Redirects to the appropriate dashboard if logged in,
    otherwise redirects to the login page.
    """
    user = get_logged_in_user()
    if not user:
        return redirect(url_for('login_view'))
    
    if user['role'] == 'admin':
        return redirect(url_for('admin_dashboard'))
    elif user['role'] == 'security':
        return redirect(url_for('security_dashboard'))
    else:
        return redirect(url_for('employee_dashboard'))


@app.route('/login', methods=['GET', 'POST'])
def login_view():
    """Renders login page and handles login form submission."""
    if request.method == 'POST':
        # Handles form login
        username = request.form.get('username')
        password = request.form.get('password')
        
        user = Database.query("SELECT * FROM users WHERE username = %s", (username,), one=True)
        
        if user and check_password_hash(user['password'], password):
            # Save user session
            session['user'] = {
                'id': user['id'],
                'username': user['username'],
                'role': user['role'],
                'email': user['email']
            }
            return redirect(url_for('index'))
        else:
            return render_template('login.html', error="Invalid username or password.")
            
    return render_template('login.html')


@app.route('/signup', methods=['GET', 'POST'])
def signup_view():
    """Renders registration page and creates new user accounts."""
    if request.method == 'POST':
        username = request.form.get('username')
        email = request.form.get('email')
        password = request.form.get('password')
        role = request.form.get('role', 'employee')
        
        if not username or not email or not password:
            return render_template('signup.html', error="All fields are required.")
            
        # Check if username or email already registered
        existing_user = Database.query(
            "SELECT * FROM users WHERE username = %s OR email = %s",
            (username, email),
            one=True
        )
        if existing_user:
            return render_template('signup.html', error="Username or Email already registered.")
            
        hashed_password = generate_password_hash(password)
        
        try:
            # Create user
            user_id = Database.execute(
                "INSERT INTO users (username, password, email, role) VALUES (%s, %s, %s, %s)",
                (username, hashed_password, email, role)
            )
            
            # Log the user in automatically
            session['user'] = {
                'id': user_id,
                'username': username,
                'role': role,
                'email': email
            }
            return redirect(url_for('index'))
        except Exception as e:
            return render_template('signup.html', error=f"Registration failed: {str(e)}")
            
    return render_template('signup.html')


@app.route('/logout')
def logout():
    """Clears user session and redirects to login page."""
    session.clear()
    return redirect(url_for('login_view'))


@app.route('/admin')
def admin_dashboard():
    """Renders Admin Workspace Management panel."""
    if not require_role(['admin']):
        return redirect(url_for('login_view'))
    
    # Fetch lists to display in Admin Panels
    users = Database.query("SELECT id, username, email, role FROM users ORDER BY username ASC")
    return render_template('admin.html', user=session['user'], users=users)


@app.route('/employee')
def employee_dashboard():
    """Renders Employee seat, room, asset, and parking booking panel."""
    if not require_role(['employee']):
        return redirect(url_for('login_view'))
    
    return render_template('employee.html', user=session['user'])


@app.route('/security')
def security_dashboard():
    """Renders Security visitor logs console."""
    if not require_role(['security', 'admin']):
        return redirect(url_for('login_view'))
    
    return render_template('security.html', user=session['user'])


@app.route('/visitor/register')
def visitor_registration():
    """Public registration landing page for checking in via QR Code."""
    # We fetch all active employees to display as potential host options in dropdown
    hosts = Database.query("SELECT id, username, email FROM users WHERE role = 'employee' ORDER BY username ASC")
    return render_template('visitor.html', hosts=hosts)


@app.route('/visitor/qr')
def visitor_qr_page():
    """Displays QR code page for scanning to register visitors."""
    # We construct the full URL that the QR code should point to
    host_url = request.url_root.rstrip('/') + url_for('visitor_registration')
    return render_template('visitor_qr.html', registration_url=host_url)


# =========================================================================
# API SECTION: USER MANAGEMENT
# =========================================================================

@app.route('/api/users/employees', methods=['GET'])
def get_employees():
    """Fetches a list of all active employee users."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
    
    employees = Database.query("SELECT id, username, email FROM users WHERE role = 'employee' ORDER BY username ASC")
    return jsonify(employees)


# =========================================================================
# API SECTION: SEAT BOOKINGS & CANVAS LAYOUT
# =========================================================================

@app.route('/api/layout', methods=['GET'])
def get_layout():
    """
    Fetches layout definitions:
    1. List of seats
    2. List of meeting rooms
    3. Floor map background image path
    """
    seats = Database.query("SELECT * FROM seats")
    rooms = Database.query("SELECT * FROM meeting_rooms")
    
    # Check if custom floor map exists, else use placeholder logic
    map_image = 'static/uploads/floor_plan.png'
    map_exists = os.path.exists(os.path.join(app.root_path, map_image))
    
    return jsonify({
        'seats': seats,
        'rooms': rooms,
        'has_map': map_exists,
        'map_url': '/' + map_image if map_exists else None
    })


@app.route('/api/layout/save', methods=['POST'])
def save_layout():
    """
    Saves positions of seats and meeting rooms designed on the admin Canvas.
    Updates existing elements, inserts new ones, and deletes removed ones.
    """
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
    
    data = request.json or {}
    seats_list = data.get('seats', [])
    rooms_list = data.get('rooms', [])
    
    # 1. Synchronize seats
    active_seat_ids = []
    for seat in seats_list:
        seat_id = seat.get('id')
        name = seat.get('name')
        x = int(seat.get('x', 0))
        y = int(seat.get('y', 0))
        status = seat.get('status', 'available')
        
        if seat_id:
            # Update existing seat
            Database.execute(
                "UPDATE seats SET name = %s, x = %s, y = %s, status = %s WHERE id = %s",
                (name, x, y, status, seat_id)
            )
            active_seat_ids.append(seat_id)
        else:
            # Create new seat
            new_id = Database.execute(
                "INSERT INTO seats (name, x, y, status) VALUES (%s, %s, %s, %s)",
                (name, x, y, status)
            )
            active_seat_ids.append(new_id)
            
    # Remove seats that were deleted in the Canvas editor
    if active_seat_ids:
        format_strings = ','.join(['%s'] * len(active_seat_ids))
        Database.execute("DELETE FROM seats WHERE id NOT IN ({})".format(format_strings), tuple(active_seat_ids))
    else:
        Database.execute("DELETE FROM seats")
        
    # 2. Synchronize meeting rooms
    active_room_ids = []
    for room in rooms_list:
        room_id = room.get('id')
        name = room.get('name')
        capacity = int(room.get('capacity', 4))
        x = int(room.get('x', 0))
        y = int(room.get('y', 0))
        width = int(room.get('width', 80))
        height = int(room.get('height', 80))
        
        if room_id:
            # Update existing room
            Database.execute(
                "UPDATE meeting_rooms SET name = %s, capacity = %s, x = %s, y = %s, width = %s, height = %s WHERE id = %s",
                (name, capacity, x, y, width, height, room_id)
            )
            active_room_ids.append(room_id)
        else:
            # Create new room
            new_id = Database.execute(
                "INSERT INTO meeting_rooms (name, capacity, x, y, width, height) VALUES (%s, %s, %s, %s, %s, %s)",
                (name, capacity, x, y, width, height)
            )
            active_room_ids.append(new_id)
            
    # Remove rooms that were deleted in Canvas editor
    if active_room_ids:
        format_strings = ','.join(['%s'] * len(active_room_ids))
        Database.execute("DELETE FROM meeting_rooms WHERE id NOT IN ({})".format(format_strings), tuple(active_room_ids))
    else:
        Database.execute("DELETE FROM meeting_rooms")
        
    return jsonify({'success': True, 'message': 'Floor map layout updated successfully'})


@app.route('/api/layout/upload_image', methods=['POST'])
def upload_layout_image():
    """Allows admin to upload floor plan background image."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400
        
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'Empty filename'}), 400
        
    if file and allowed_file(file.filename):
        # We always overwrite the image to static/uploads/floor_plan.png for convenience
        filename = 'floor_plan.png'
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        return jsonify({'success': True, 'message': 'Image uploaded successfully', 'url': '/static/uploads/' + filename})
        
    return jsonify({'error': 'Invalid file format. Please upload JPG, PNG, WEBP, or GIF.'}), 400


@app.route('/api/seats/bookings', methods=['GET'])
def get_seat_bookings():
    """Fetches seat booking details for a specific date (YYYY-MM-DD)."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
        
    date_str = request.args.get('date')
    if not date_str:
        date_str = datetime.date.today().strftime('%Y-%m-%d')
        
    # Fetch active bookings for this date join users to show who booked
    bookings = Database.query(
        """SELECT sb.id, sb.seat_id, sb.user_id, u.username 
           FROM seat_bookings sb 
           JOIN users u ON sb.user_id = u.id 
           WHERE sb.booking_date = %s AND sb.status = 'active'""",
        (date_str,)
    )
    return jsonify(bookings)


@app.route('/api/seats/book', methods=['POST'])
def book_seat():
    """Books a seat for the logged-in user on a selected date."""
    user = get_logged_in_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
        
    data = request.json or {}
    seat_id = data.get('seat_id')
    date_str = data.get('booking_date')
    
    if not seat_id or not date_str:
        return jsonify({'error': 'Seat ID and date are required'}), 400
        
    # Check if seat is reserved (reserved seats are permanent restrictions)
    seat = Database.query("SELECT * FROM seats WHERE id = %s", (seat_id,), one=True)
    if not seat:
        return jsonify({'error': 'Seat not found'}), 404
        
    if seat['status'] == 'reserved':
        return jsonify({'error': 'This seat is reserved and cannot be booked'}), 400
        
    # Check if already booked for that date
    already_booked = Database.query(
        "SELECT * FROM seat_bookings WHERE seat_id = %s AND booking_date = %s AND status = 'active'",
        (seat_id, date_str),
        one=True
    )
    if already_booked:
        return jsonify({'error': 'Seat is already booked for this date'}), 400
        
    # Prevent user from booking multiple seats on the same day
    user_booked = Database.query(
        "SELECT * FROM seat_bookings WHERE user_id = %s AND booking_date = %s AND status = 'active'",
        (user['id'], date_str),
        one=True
    )
    if user_booked:
        return jsonify({'error': 'You have already booked a seat for this day. Cancel it first.'}), 400
        
    # Insert booking record
    Database.execute(
        "INSERT INTO seat_bookings (seat_id, user_id, booking_date, status) VALUES (%s, %s, %s, 'active')",
        (seat_id, user['id'], date_str)
    )
    return jsonify({'success': True, 'message': 'Seat booked successfully!'})


@app.route('/api/seats/cancel', methods=['POST'])
def cancel_seat_booking():
    """Cancels a seat booking for the logged-in user."""
    user = get_logged_in_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
        
    data = request.json or {}
    booking_id = data.get('booking_id')
    seat_id = data.get('seat_id')
    date_str = data.get('booking_date')
    
    if booking_id:
        # Cancel using booking_id
        booking = Database.query("SELECT * FROM seat_bookings WHERE id = %s", (booking_id,), one=True)
        if not booking:
            return jsonify({'error': 'Booking not found'}), 404
            
        if booking['user_id'] != user['id'] and user['role'] != 'admin':
            return jsonify({'error': 'Unauthorized to cancel this booking'}), 403
            
        Database.execute("DELETE FROM seat_bookings WHERE id = %s", (booking_id,))
    elif seat_id and date_str:
        # Cancel using seat_id and date
        booking = Database.query(
            "SELECT * FROM seat_bookings WHERE seat_id = %s AND booking_date = %s AND user_id = %s",
            (seat_id, date_str, user['id']),
            one=True
        )
        if not booking:
            return jsonify({'error': 'No active booking found for this seat and date'}), 404
            
        Database.execute("DELETE FROM seat_bookings WHERE id = %s", (booking['id'],))
    else:
        return jsonify({'error': 'Booking ID or Seat ID & Date is required'}), 400
        
    return jsonify({'success': True, 'message': 'Booking cancelled successfully.'})


# =========================================================================
# API SECTION: MEETING ROOM BOOKINGS
# =========================================================================

@app.route('/api/rooms', methods=['GET'])
def get_rooms():
    """Lists all meeting rooms."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
    rooms = Database.query("SELECT * FROM meeting_rooms ORDER BY name ASC")
    return jsonify(rooms)


@app.route('/api/rooms/bookings', methods=['GET'])
def get_room_bookings():
    """Fetches room booking details for a specific date (YYYY-MM-DD)."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
        
    date_str = request.args.get('date')
    if not date_str:
        date_str = datetime.date.today().strftime('%Y-%m-%d')
        
    bookings = Database.query(
        """SELECT mb.*, mr.name as room_name, u.username 
           FROM meeting_bookings mb
           JOIN meeting_rooms mr ON mb.room_id = mr.id 
           JOIN users u ON mb.user_id = u.id 
           WHERE mb.booking_date = %s ORDER BY mb.start_time ASC""",
        (date_str,)
    )
    
    # Format time objects to string format HH:MM
    for b in bookings:
        # PyMySQL can return timedeltas/time objects, let's normalize to HH:MM strings
        if isinstance(b['start_time'], datetime.timedelta):
            # Convert timedelta to HH:MM
            hours, remainder = divmod(b['start_time'].seconds, 3600)
            minutes, _ = divmod(remainder, 60)
            b['start_time'] = f"{hours:02d}:{minutes:02d}"
        else:
            b['start_time'] = str(b['start_time'])[:5]
            
        if isinstance(b['end_time'], datetime.timedelta):
            hours, remainder = divmod(b['end_time'].seconds, 3600)
            minutes, _ = divmod(remainder, 60)
            b['end_time'] = f"{hours:02d}:{minutes:02d}"
        else:
            b['end_time'] = str(b['end_time'])[:5]
            
    return jsonify(bookings)


@app.route('/api/rooms/create', methods=['POST'])
def create_room():
    """Allows admin to create a new meeting room."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    data = request.json or {}
    name = data.get('name')
    capacity = data.get('capacity')
    
    if not name or not capacity:
        return jsonify({'error': 'Room name and capacity are required'}), 400
        
    # Places the room at default Canvas coordinates if not specified
    x = data.get('x', 450)
    y = data.get('y', 100)
    width = data.get('width', 100)
    height = data.get('height', 80)
    
    new_id = Database.execute(
        "INSERT INTO meeting_rooms (name, capacity, x, y, width, height) VALUES (%s, %s, %s, %s, %s, %s)",
        (name, capacity, x, y, width, height)
    )
    return jsonify({'success': True, 'room_id': new_id, 'message': 'Room created successfully!'})


@app.route('/api/rooms/book', methods=['POST'])
def book_room():
    """Books a meeting room for the logged-in user, enforcing overlap checks."""
    user = get_logged_in_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
        
    data = request.json or {}
    room_id = data.get('room_id')
    date_str = data.get('booking_date')
    start_time = data.get('start_time')  # HH:MM
    end_time = data.get('end_time')      # HH:MM
    purpose = data.get('purpose', '')
    
    if not all([room_id, date_str, start_time, end_time]):
        return jsonify({'error': 'Missing booking fields'}), 400
        
    if start_time >= end_time:
        return jsonify({'error': 'Start time must be before end time'}), 400
        
    # Check for overlapping bookings in the database:
    # Overlap formula: NOT (new_end <= existing_start OR new_start >= existing_end)
    overlapping = Database.query(
        """SELECT * FROM meeting_bookings 
           WHERE room_id = %s AND booking_date = %s 
           AND NOT (end_time <= %s OR start_time >= %s)""",
        (room_id, date_str, start_time, end_time)
    )
    
    if overlapping:
        return jsonify({'error': 'This room is already booked during the selected time period'}), 400
        
    # Create booking
    Database.execute(
        """INSERT INTO meeting_bookings (room_id, user_id, booking_date, start_time, end_time, purpose) 
           VALUES (%s, %s, %s, %s, %s, %s)""",
        (room_id, user['id'], date_str, start_time, end_time, purpose)
    )
    return jsonify({'success': True, 'message': 'Meeting room booked successfully!'})


@app.route('/api/rooms/cancel', methods=['POST'])
def cancel_room_booking():
    """Cancels a room booking."""
    user = get_logged_in_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
        
    data = request.json or {}
    booking_id = data.get('booking_id')
    
    if not booking_id:
        return jsonify({'error': 'Booking ID is required'}), 400
        
    booking = Database.query("SELECT * FROM meeting_bookings WHERE id = %s", (booking_id,), one=True)
    if not booking:
        return jsonify({'error': 'Booking not found'}), 404
        
    if booking['user_id'] != user['id'] and user['role'] != 'admin':
        return jsonify({'error': 'Unauthorized to cancel this booking'}), 403
        
    Database.execute("DELETE FROM meeting_bookings WHERE id = %s", (booking_id,))
    return jsonify({'success': True, 'message': 'Meeting booking cancelled successfully.'})


# =========================================================================
# API SECTION: ASSET MANAGEMENT
# =========================================================================

@app.route('/api/assets', methods=['GET'])
def get_assets():
    """Lists all assets in inventory and includes assignment and seat details."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
        
    assets = Database.query(
        """SELECT a.*, aa.user_id, aa.id as assignment_id, u.username as assigned_to, s.name as seat_name 
           FROM assets a
           LEFT JOIN asset_assignments aa ON a.id = aa.asset_id AND aa.returned_date IS NULL
           LEFT JOIN users u ON aa.user_id = u.id
           LEFT JOIN seats s ON a.seat_id = s.id
           ORDER BY a.id DESC"""
    )
    return jsonify(assets)


@app.route('/api/assets/add', methods=['POST'])
def add_asset():
    """Allows admin to register a new asset linked optionally to a seat."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    data = request.json or {}
    serial_number = data.get('serial_number')
    asset_type = data.get('type')
    model = data.get('model')
    seat_id = data.get('seat_id')
    if seat_id == "":
        seat_id = None
        
    if not all([serial_number, asset_type, model]):
        return jsonify({'error': 'All fields are required'}), 400
        
    try:
        new_id = Database.execute(
            "INSERT INTO assets (serial_number, type, model, status, seat_id) VALUES (%s, %s, %s, 'available', %s)",
            (serial_number, asset_type, model, seat_id)
        )
        return jsonify({'success': True, 'asset_id': new_id, 'message': 'Asset registered successfully!'})
    except Exception as e:
        return jsonify({'error': 'Asset serial number might already exist.'}), 400


@app.route('/api/assets/edit/<int:asset_id>', methods=['POST'])
def edit_asset(asset_id):
    """Allows admin to update details of an asset."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    data = request.json or {}
    serial_number = data.get('serial_number')
    asset_type = data.get('type')
    model = data.get('model')
    status = data.get('status')
    seat_id = data.get('seat_id')
    if seat_id == "":
        seat_id = None
        
    if not all([serial_number, asset_type, model, status]):
        return jsonify({'error': 'All fields are required'}), 400
        
    try:
        Database.execute(
            "UPDATE assets SET serial_number = %s, type = %s, model = %s, status = %s, seat_id = %s WHERE id = %s",
            (serial_number, asset_type, model, status, seat_id, asset_id)
        )
        return jsonify({'success': True, 'message': 'Asset updated successfully.'})
    except Exception as e:
        return jsonify({'error': 'Update failed. Serial number might conflict.'}), 400


@app.route('/api/seats/<int:seat_id>/assets', methods=['GET'])
def get_seat_assets(seat_id):
    """Fetches all assets located at a specific seat."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
    assets = Database.query(
        "SELECT id, serial_number, type, model FROM assets WHERE seat_id = %s",
        (seat_id,)
    )
    return jsonify(assets)


@app.route('/api/assets/delete/<int:asset_id>', methods=['POST'])
def delete_asset(asset_id):
    """Deletes an asset from the inventory."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    Database.execute("DELETE FROM assets WHERE id = %s", (asset_id,))
    return jsonify({'success': True, 'message': 'Asset deleted successfully.'})


@app.route('/api/assets/assign', methods=['POST'])
def assign_asset():
    """Assigns an asset to an employee."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    data = request.json or {}
    asset_id = data.get('asset_id')
    user_id = data.get('user_id')
    notes = data.get('notes', '')
    
    if not asset_id or not user_id:
        return jsonify({'error': 'Asset and employee must be specified'}), 400
        
    # Check if asset is already assigned
    asset = Database.query("SELECT * FROM assets WHERE id = %s", (asset_id,), one=True)
    if not asset or asset['status'] != 'available':
        return jsonify({'error': 'Asset is not available for assignment'}), 400
        
    # 1. Update asset status
    Database.execute("UPDATE assets SET status = 'assigned' WHERE id = %s", (asset_id,))
    
    # 2. Add assignment log
    Database.execute(
        "INSERT INTO asset_assignments (asset_id, user_id, notes) VALUES (%s, %s, %s)",
        (asset_id, user_id, notes)
    )
    
    return jsonify({'success': True, 'message': 'Asset assigned successfully!'})


@app.route('/api/assets/return/<int:assignment_id>', methods=['POST'])
def return_asset(assignment_id):
    """Marks an assigned asset as returned."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    assignment = Database.query("SELECT * FROM asset_assignments WHERE id = %s", (assignment_id,), one=True)
    if not assignment or assignment['returned_date'] is not None:
        return jsonify({'error': 'Invalid or already completed assignment'}), 400
        
    # Update returned date
    Database.execute(
        "UPDATE asset_assignments SET returned_date = CURRENT_TIMESTAMP WHERE id = %s",
        (assignment_id,)
    )
    
    # Reset asset status to available
    Database.execute("UPDATE assets SET status = 'available' WHERE id = %s", (assignment['asset_id'],))
    
    return jsonify({'success': True, 'message': 'Asset returned and marked as available.'})


@app.route('/api/assets/history', methods=['GET'])
def get_assets_history():
    """Retrieves list of all assignments (history log)."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
        
    history = Database.query(
        """SELECT aa.*, a.serial_number, a.model, a.type, u.username as assigned_to 
           FROM asset_assignments aa
           JOIN assets a ON aa.asset_id = a.id
           JOIN users u ON aa.user_id = u.id
           ORDER BY aa.assigned_date DESC"""
    )
    
    # Format datetimes
    for h in history:
        h['assigned_date'] = h['assigned_date'].strftime('%Y-%m-%d %H:%M')
        if h['returned_date']:
            h['returned_date'] = h['returned_date'].strftime('%Y-%m-%d %H:%M')
            
    return jsonify(history)


@app.route('/api/assets/my', methods=['GET'])
def get_my_assets():
    """Allows logged-in employees to see assets currently assigned to them."""
    user = get_logged_in_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
        
    my_assets = Database.query(
        """SELECT aa.assigned_date, aa.notes, a.serial_number, a.model, a.type 
           FROM asset_assignments aa
           JOIN assets a ON aa.asset_id = a.id
           WHERE aa.user_id = %s AND aa.returned_date IS NULL
           ORDER BY aa.assigned_date DESC""",
        (user['id'],)
    )
    for a in my_assets:
        a['assigned_date'] = a['assigned_date'].strftime('%Y-%m-%d %H:%M')
        
    return jsonify(my_assets)


# =========================================================================
# API SECTION: PARKING SLOTS
# =========================================================================

@app.route('/api/parking/slots', methods=['GET'])
def get_parking_slots():
    """Fetches parking slots and indicates booking status for selected date."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
        
    date_str = request.args.get('date')
    if not date_str:
        date_str = datetime.date.today().strftime('%Y-%m-%d')
        
    # Get all slots
    slots = Database.query("SELECT * FROM parking_slots ORDER BY slot_number ASC")
    
    # Get all active bookings for this date
    bookings = Database.query(
        """SELECT pb.id as booking_id, pb.slot_id, pb.user_id, u.username 
           FROM parking_bookings pb
           JOIN users u ON pb.user_id = u.id
           WHERE pb.booking_date = %s AND pb.status = 'active'""",
        (date_str,)
    )
    
    # Map bookings by slot_id
    booking_map = {b['slot_id']: b for b in bookings}
    
    for slot in slots:
        booking = booking_map.get(slot['id'])
        if booking:
            slot['is_booked'] = True
            slot['booking_id'] = booking['booking_id']
            slot['booked_by_id'] = booking['user_id']
            slot['booked_by_name'] = booking['username']
        else:
            slot['is_booked'] = False
            slot['booking_id'] = None
            slot['booked_by_id'] = None
            slot['booked_by_name'] = None
            
    return jsonify(slots)


@app.route('/api/parking/create', methods=['POST'])
def create_parking_slot():
    """Allows admin to register a new parking slot."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    data = request.json or {}
    slot_number = data.get('slot_number')
    slot_type = data.get('type')  # car or bike
    
    if not slot_number or not slot_type:
        return jsonify({'error': 'Slot number and type are required'}), 400
        
    try:
        new_id = Database.execute(
            "INSERT INTO parking_slots (slot_number, type, status) VALUES (%s, %s, 'available')",
            (slot_number, slot_type)
        )
        return jsonify({'success': True, 'slot_id': new_id, 'message': 'Parking slot created!'})
    except Exception as e:
        return jsonify({'error': 'Slot number already exists.'}), 400


@app.route('/api/parking/book', methods=['POST'])
def book_parking_slot():
    """Books a parking slot for the logged-in user on a selected date."""
    user = get_logged_in_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
        
    data = request.json or {}
    slot_id = data.get('slot_id')
    date_str = data.get('booking_date')
    
    if not slot_id or not date_str:
        return jsonify({'error': 'Slot ID and date are required'}), 400
        
    # Check if already booked
    already_booked = Database.query(
        "SELECT * FROM parking_bookings WHERE slot_id = %s AND booking_date = %s AND status = 'active'",
        (slot_id, date_str),
        one=True
    )
    if already_booked:
        return jsonify({'error': 'Slot is already booked for this date'}), 400
        
    # Prevent user from booking multiple spots on same day
    user_booked = Database.query(
        "SELECT * FROM parking_bookings WHERE user_id = %s AND booking_date = %s AND status = 'active'",
        (user['id'], date_str),
        one=True
    )
    if user_booked:
        return jsonify({'error': 'You have already booked a parking slot for this day.'}), 400
        
    Database.execute(
        "INSERT INTO parking_bookings (slot_id, user_id, booking_date, status) VALUES (%s, %s, %s, 'active')",
        (slot_id, user['id'], date_str)
    )
    return jsonify({'success': True, 'message': 'Parking spot booked!'})


@app.route('/api/parking/cancel', methods=['POST'])
def cancel_parking_booking():
    """Cancels a parking booking."""
    user = get_logged_in_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
        
    data = request.json or {}
    booking_id = data.get('booking_id')
    
    if not booking_id:
        return jsonify({'error': 'Booking ID is required'}), 400
        
    booking = Database.query("SELECT * FROM parking_bookings WHERE id = %s", (booking_id,), one=True)
    if not booking:
        return jsonify({'error': 'Booking not found'}), 404
        
    if booking['user_id'] != user['id'] and user['role'] != 'admin':
        return jsonify({'error': 'Unauthorized to cancel this booking'}), 403
        
    Database.execute("DELETE FROM parking_bookings WHERE id = %s", (booking_id,))
    return jsonify({'success': True, 'message': 'Parking booking cancelled.'})


@app.route('/api/parking/layout', methods=['GET'])
def get_parking_layout():
    """Fetches parking slots coordinates layout and background image path."""
    if not get_logged_in_user():
        return jsonify({'error': 'Unauthorized'}), 401
    slots = Database.query("SELECT * FROM parking_slots")
    
    map_image = 'static/uploads/parking_plan.png'
    map_exists = os.path.exists(os.path.join(app.root_path, map_image))
    
    return jsonify({
        'slots': slots,
        'has_map': map_exists,
        'map_url': '/' + map_image if map_exists else None
    })


@app.route('/api/parking/layout/save', methods=['POST'])
def save_parking_layout():
    """Saves slots layout coordinates designed on the admin Parking Canvas."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    data = request.json or {}
    slots_list = data.get('slots', [])
    
    active_slot_ids = []
    for slot in slots_list:
        slot_id = slot.get('id')
        slot_number = slot.get('slot_number')
        slot_type = slot.get('type', 'car')
        x = int(slot.get('x', 100))
        y = int(slot.get('y', 100))
        width = int(slot.get('width', 60))
        height = int(slot.get('height', 100))
        
        if slot_id:
            Database.execute(
                "UPDATE parking_slots SET slot_number = %s, type = %s, x = %s, y = %s, width = %s, height = %s WHERE id = %s",
                (slot_number, slot_type, x, y, width, height, slot_id)
            )
            active_slot_ids.append(slot_id)
        else:
            new_id = Database.execute(
                "INSERT INTO parking_slots (slot_number, type, status, x, y, width, height) VALUES (%s, %s, 'available', %s, %s, %s, %s)",
                (slot_number, slot_type, x, y, width, height)
            )
            active_slot_ids.append(new_id)
            
    if active_slot_ids:
        format_strings = ','.join(['%s'] * len(active_slot_ids))
        Database.execute("DELETE FROM parking_slots WHERE id NOT IN ({})".format(format_strings), tuple(active_slot_ids))
    else:
        Database.execute("DELETE FROM parking_slots")
        
    return jsonify({'success': True, 'message': 'Parking layout design saved successfully!'})


@app.route('/api/parking/layout/upload_image', methods=['POST'])
def upload_parking_layout_image():
    """Allows admin to upload parking layout background image."""
    if not require_role(['admin']):
        return jsonify({'error': 'Admin privileges required'}), 403
        
    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400
        
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'Empty filename'}), 400
        
    if file and allowed_file(file.filename):
        filename = 'parking_plan.png'
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        return jsonify({'success': True, 'message': 'Parking map layout image uploaded successfully', 'url': '/static/uploads/' + filename})
        
    return jsonify({'error': 'Invalid file format. Please upload JPG, PNG, WEBP, or GIF.'}), 400


# =========================================================================
# API SECTION: VISITOR MANAGEMENT
# =========================================================================

@app.route('/api/visitors/active', methods=['GET'])
def get_active_visitors():
    """Retrieves lists of visitors. Returns all active/inside visitors as well as historical."""
    if not require_role(['security', 'admin']):
        return jsonify({'error': 'Unauthorized'}), 401
        
    # Join host employee user detail
    visitors = Database.query(
        """SELECT v.*, u.username as host_name 
           FROM visitors v
           JOIN users u ON v.host_employee_id = u.id
           ORDER BY v.checkin_time DESC"""
    )
    
    # Format timestamps
    for v in visitors:
        v['checkin_time'] = v['checkin_time'].strftime('%Y-%m-%d %H:%M')
        if v['checkout_time']:
            v['checkout_time'] = v['checkout_time'].strftime('%Y-%m-%d %H:%M')
            
    return jsonify(visitors)


@app.route('/api/visitors/checkin', methods=['POST'])
def visitor_checkin():
    """
    Public self-registration for visitors scanning the office QR.
    Sets check-in timestamp and status to 'Inside'.
    """
    # Public route, no authentication needed (filled out by visitor themselves)
    data = request.json or {}
    name = data.get('name')
    mobile = data.get('mobile')
    email = data.get('email')
    company = data.get('company')
    purpose = data.get('purpose')
    host_employee_id = data.get('host_employee_id')
    
    if not all([name, mobile, email, company, purpose, host_employee_id]):
        return jsonify({'error': 'All fields are required to register'}), 400
        
    Database.execute(
        """INSERT INTO visitors (name, mobile, email, company, purpose, host_employee_id, status) 
           VALUES (%s, %s, %s, %s, %s, %s, 'Inside')""",
        (name, mobile, email, company, purpose, host_employee_id)
    )
    return jsonify({'success': True, 'message': 'Check-in registered successfully! Welcome to the workplace.'})


@app.route('/api/visitors/checkout/<int:visitor_id>', methods=['POST'])
def visitor_checkout(visitor_id):
    """
    Security action to check out a visitor.
    Updates status to 'Checked Out' and records checkout time.
    """
    if not require_role(['security', 'admin']):
        return jsonify({'error': 'Security access required'}), 403
        
    visitor = Database.query("SELECT * FROM visitors WHERE id = %s", (visitor_id,), one=True)
    if not visitor:
        return jsonify({'error': 'Visitor record not found'}), 404
        
    Database.execute(
        "UPDATE visitors SET status = 'Checked Out', checkout_time = CURRENT_TIMESTAMP WHERE id = %s",
        (visitor_id,)
    )
    return jsonify({'success': True, 'message': 'Visitor checked out successfully.'})


if __name__ == '__main__':
    # Running development server
    app.run(debug=True, host='0.0.0.0', port=5001)
