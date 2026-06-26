import os

# Secret key for signing sessions
SECRET_KEY = os.environ.get('SECRET_KEY', 'smart-workplace-secret-key-12345')

# MySQL Database Configurations
DB_HOST = os.environ.get('DB_HOST', 'localhost')
DB_USER = os.environ.get('DB_USER', 'root')
DB_PASSWORD = os.environ.get('DB_PASSWORD', 'k33rth@n@')
DB_NAME = os.environ.get('DB_NAME', 'smart_workplace')

# Upload configuration for floor plan maps
UPLOAD_FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'uploads')
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'webp'}
