from fastapi import FastAPI, Request, HTTPException, status, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
import pandas as pd #ипорт в зеленую хуйню
import os
import base64
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, utils
from cryptography.exceptions import InvalidSignature
from mailer import send_email
import time
import hashlib

# database
import sqlite3
connection = sqlite3.connect('my_database.db')
cursor = connection.cursor()
cursor.execute('''
CREATE TABLE IF NOT EXISTS students (
    fullname TEXT NOT NULL,
    students_group TEXT NOT NULL,
    login TEXT NOT NULL PRIMARY KEY,
    password TEXT NOT NULL,
    public_key TEXT
)
''')

cursor.execute("DROP TABLE IF EXISTS present")

cursor.execute('''
CREATE TABLE present  (
    login TEXT NOT NULL PRIMARY KEY,
    fullname TEXT NOT NULL,
    students_group TEXT NOT NULL
)
''')

connection.commit()

try:
    os.remove("result.xlsx")
except FileNotFoundError:
    pass

app = FastAPI()

app.add_middleware(
  CORSMiddleware,
  allow_origins=["*"],
  allow_methods=["*"],
  allow_headers=["*"]
)

valid_key = None

@app.post("/")
async def root(request: Request):
    global valid_key

    login = request.headers.get("user-login")
    print("sdfsdfsd", login)
    if not login: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Укаите логин")

    password = request.headers.get("user-password")
    if not password: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Укажите пароль")

    key = await request.body()
    if not key: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="внутренняя ошибка")

    if login == os.getenv("TEACHER_LOGIN") and password == os.getenv("TEACHER_PASSWORD"):
        valid_key = key
        if not key: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="key is null")
        if key == "ulstu": await send_email("", "test 3", "результат посещаемости", "result.xlsx")
        return

    signature = request.headers.get("user-signature")
    if not signature: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="signature is null")

#database
    cursor.execute("SELECT password, fullname, students_group, public_key FROM students WHERE login = ?", (login,))
    result = cursor.fetchone()
   
    if not result:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="login not found")
    valid_password, fullname, group, public_key_b64 = result
    password = password = hashlib.sha256(str(password).encode('utf-8')).hexdigest()
    if password == valid_password:
        if key == valid_key:
            verify_signature(public_key_b64, signature, key, login, fullname, group)  
        else: raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="wrong key")
    else: raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="wrong password")

def verify_signature(public_key_b64: str, signature_b64: str, signed_data: str, login, fullname, group):
    public_key_bytes = base64.b64decode(public_key_b64)
    signature_bytes = base64.b64decode(signature_b64)

    public_key = ec.EllipticCurvePublicKey.from_encoded_point(
        curve=ec.SECP256R1(),
        data=public_key_bytes
    )

    r = int.from_bytes(signature_bytes[:32], byteorder="big")
    s = int.from_bytes(signature_bytes[32:], byteorder="big")
    der_signature = utils.encode_dss_signature(r, s)
    try:
        public_key.verify(
        signature=der_signature,
        data=signed_data,
        signature_algorithm=ec.ECDSA(hashes.SHA256())
        ) 
        cursor.execute("INSERT INTO present(login, fullname, students_group) VALUES(?, ?, ?) ON CONFLICT(login) DO NOTHING", (login, fullname, group))
        connection.commit()
    except InvalidSignature: return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Некорректная сессия")

@app.post("/recovery")
async def recovery(request:Request):
    login = request.headers.get("user-login")
    if not login: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Укажите логин")

    password = request.headers.get("user-password")
    if not password: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Укажите пароль")

    public_key = request.headers.get("user-public-key")
    if not public_key: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="public_key is null")


    cursor.execute("SELECT password, time FROM students WHERE login = ?", (login,))
    result = cursor.fetchone()
    if not result: raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Неверный логин")
    valid_password, our_time = result
    real_time = int(time.time()) 
    difference = real_time - our_time

    password = password = hashlib.sha256(str(password).encode('utf-8')).hexdigest()
    if password == valid_password:
        if difference > 2419200:
            cursor.execute("UPDATE students SET public_key = ? time = unixepoch() WHERE login = ?", (public_key, login))
            connection.commit()
        else: raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Неверный пароль")
    else: raise HTTPException(status_code=status.HTTP_401__UNAUTHORIZED, detail="С момента смены устройства должно пройти не менее 30 дней")

@app.post("/verify")
async def verivy(request:Request):
    login = request.headers.get("user-login")
    if not login: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Укажите логин")

    password = request.headers.get("user-password")
    if not password: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Укажите пароль")
    
    if login == os.getenv("TEACHER_LOGIN"):
        if password == os.getenv("TEACHER_PASSWORD"): return "teacher"
        else: raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Неверный пароль")
    else:
        cursor.execute("SELECT password, public_key FROM students WHERE login = ?", (login,)) #чиста заколхозили по каiiiifuuuuu
        correct_password = cursor.fetchone()
        if correct_password: correct_password = correct_password[0]
        if not correct_password: raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Неверный логин")
        public_key = request.headers.get("user-public-key")
        if not public_key: raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="public_key is null")

        password = password = hashlib.sha256(str(password).encode('utf-8')).hexdigest()
        if password == correct_password:
            cursor.execute("UPDATE students SET public_key = ?, time = unixepoch() WHERE login = ? AND (public_key IS NULL OR public_key = '')", (public_key, login))
            connection.commit()
            cursor.execute("SELECT public_key FROM students WHERE login = ?", (login,))
            got_public_key = cursor.fetchone()[0]
            if got_public_key != public_key: raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Некоректная сессия")
            return "student"
        else: raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Неверный пароль")
    

@app.on_event("shutdown")
async def shutdown():
#import to green xyinia
    df = pd.read_sql_query("SELECT students_group, fullname FROM present", connection)
    df = df.sort_values(
    by=["students_group", "fullname"],
    key=lambda s: s.str.lower().str.replace("ё", "е")
)
    df.to_excel("result.xlsx", index=False)
    connection.close()