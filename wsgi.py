# PythonAnywhere: در تب Web مسیر WSGI را به این فایل اشاره بده
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from elysium import create_app
application = create_app()
