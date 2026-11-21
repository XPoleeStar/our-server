<<<<<<< HEAD
import hashlib
import sqlite3

hash_object = hashlib.sha256(text.encode('utf-8'))
hex_digest = hash_object.hexdigest()


connection = sqlite3.connect('my_database.db')
cursor = connection.cursor()

=======
# import hashlib
# import sqlite3

# # hash_object = hashlib.sha256(text.encode('utf-8'))
# # hex_digest = hash_object.hexdigest()

# connection = sqlite3.connect('my_database.db')
# cursor = connection.cursor()

# for i in range(1, 26):
#     login = i
#     password = hashlib.sha256(str(i).encode('utf-8')).hexdigest()
#     cursor.execute("UPDATE students SET password = ? WHERE login = ?", (password, login))
# connection.commit()

import time

ts_int = int(time.time()) 
print(ts_int)
>>>>>>> 2448162 (они опять все переделали ,а именно: добавили безполезное хеширование без соли для галочки, а также убрали совсем малеькие баги изза которых сервер умирал)
