import hashlib
import sqlite3

hash_object = hashlib.sha256(text.encode('utf-8'))
hex_digest = hash_object.hexdigest()


connection = sqlite3.connect('my_database.db')
cursor = connection.cursor()

