#!/usr/bin/env bash
# ERVBLE - instalacija na mvps JEDNOM KOMANDOM (kao root):
#     bash mvps-install.sh
# Može da se pokrene više puta: ono što je već urađeno preskače.
#
# Adresa posle instalacije: https://ervbl.almaks.rs  (bez porta; Tomcat prosleđuje na ERVBLE)
#
# NE DIRA: Node 14 / nvm, ostale pm2 aplikacije, ostale baze, ufw, sertifikate.
# Tomcat dobija SAMO jedan novi <Host> za ervbl.almaks.rs; pre toga backup server.xml,
# restart tek kad potvrdiš, a ako posle restarta Tomcat ne proradi - sam vraća stari server.xml.
set -euo pipefail

DOMEN=ervbl.almaks.rs
APP=/opt/ervbl                 # kod (git clone ili prebačen folder)
NODE_V=v22.17.0                # Node samo za ERVBLE (glibc-217 build radi na Ubuntu 18.04)
NODE_DIR=/opt/ervbl-node
TOMCAT=/opt/tomcat
PROXY_DIR=/opt/ervbl-tomcat    # mali Tomcat proxy -> 127.0.0.1:PORT
PORT=3050                      # ERVBLE sluša samo lokalno, spolja se ne vidi
BAZA=almaks_erv_bla
DBUSER=ervbl
CNF=/root/.my-ervbl.cnf
REPO="${REPO:-}"               # npr. REPO=git@github.com:AlmaksBackUP/ERVBLE.git bash mvps-install.sh

korak() { echo; echo "=================== $*"; }
greska() { echo "GREŠKA: $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || greska "pokreni kao root"
command -v pm2 >/dev/null || greska "pm2 nije u PATH-u (pokreni iz običnog root terminala)"

# ---------------------------------------------------------------------------
korak "1/8 Provera servera"
if pm2 describe ervbl >/dev/null 2>&1; then
  echo "ervbl već postoji u pm2 (ponovno pokretanje skripte)"
elif ss -tln | grep -q ":$PORT "; then
  greska "port $PORT je zauzet - promeni PORT na vrhu skripte"
else
  echo "port $PORT slobodan"
fi
[[ -f $TOMCAT/conf/server.xml ]] || greska "nema $TOMCAT/conf/server.xml"
if echo | openssl s_client -connect 127.0.0.1:443 -servername $DOMEN 2>/dev/null \
     | openssl x509 -noout -checkhost $DOMEN 2>/dev/null | grep -q 'does match'; then
  echo "Tomcat sertifikat važi i za $DOMEN"
else
  echo "UPOZORENJE: Tomcat sertifikat ne pokriva $DOMEN (nije *.almaks.rs) - browser će javiti grešku sertifikata"
  read -r -p "Nastaviti ipak? [d/N] " ok; [[ $ok == d ]] || exit 1
fi

# ---------------------------------------------------------------------------
korak "2/8 Node $NODE_V samo za ERVBLE ($NODE_DIR)"
if [[ ! -x $NODE_DIR/current/bin/node ]]; then
  mkdir -p $NODE_DIR
  F=node-$NODE_V-linux-x64-glibc-217
  curl -fL -o $NODE_DIR/$F.tar.gz https://unofficial-builds.nodejs.org/download/release/$NODE_V/$F.tar.gz
  tar -xzf $NODE_DIR/$F.tar.gz -C $NODE_DIR
  ln -sfn $NODE_DIR/$F $NODE_DIR/current
fi
echo "ERVBLE Node: $($NODE_DIR/current/bin/node -v)   (sistemski i dalje: $(node -v))"

# ---------------------------------------------------------------------------
korak "3/8 Kod u $APP"
if [[ ! -f $APP/server/package.json ]]; then
  if [[ -z $REPO ]]; then
    echo "Nema koda u $APP. Dve mogućnosti:"
    echo "  a) prebaci folder ERVBLE (bez node_modules i bez server/.env) u $APP preko SmarTTY, pa ponovo: bash $0"
    echo "  b) iz GitHub-a: REPO=git@github.com:AlmaksBackUP/ERVBLE.git bash $0"
    exit 1
  fi
  [[ -f ~/.ssh/ervbl_deploy ]] || ssh-keygen -t ed25519 -N '' -C ervbl-mvps -f ~/.ssh/ervbl_deploy >/dev/null
  grep -q 'Host github-ervbl' ~/.ssh/config 2>/dev/null || printf '\nHost github-ervbl\n  HostName github.com\n  User git\n  IdentityFile ~/.ssh/ervbl_deploy\n  IdentitiesOnly yes\n  StrictHostKeyChecking accept-new\n' >> ~/.ssh/config
  echo "Dodaj ovaj ključ: GitHub -> repo -> Settings -> Deploy keys -> Add (read-only):"
  cat ~/.ssh/ervbl_deploy.pub
  read -r -p "Enter kad je ključ dodat... " _
  git clone "${REPO/github.com/github-ervbl}" $APP
fi
echo "kod: $APP"

# ---------------------------------------------------------------------------
korak "4/8 Baza $BAZA (korisnik $DBUSER vidi samo nju)"
if [[ ! -f $CNF ]]; then
  DBPASS=$(openssl rand -hex 16)
  echo "Unesi MariaDB root lozinku (ista kao za: mysql -u root -p):"
  mysql -u root -p <<SQL
CREATE DATABASE IF NOT EXISTS \`$BAZA\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER IF NOT EXISTS '$DBUSER'@'localhost' IDENTIFIED BY '$DBPASS';
CREATE USER IF NOT EXISTS '$DBUSER'@'127.0.0.1' IDENTIFIED BY '$DBPASS';
ALTER USER '$DBUSER'@'localhost' IDENTIFIED BY '$DBPASS';
ALTER USER '$DBUSER'@'127.0.0.1' IDENTIFIED BY '$DBPASS';
GRANT ALL PRIVILEGES ON \`$BAZA\`.* TO '$DBUSER'@'localhost', '$DBUSER'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL
  (umask 077; printf '[client]\nuser=%s\npassword=%s\nhost=127.0.0.1\nport=3306\n' "$DBUSER" "$DBPASS" > $CNF)
  echo "baza i korisnik napravljeni (pristup u $CNF)"
else
  echo "već postoji ($CNF)"
fi
DBPASS=$(grep '^password=' $CNF | cut -d= -f2)
mysql --defaults-extra-file=$CNF -e "SELECT 1" $BAZA >/dev/null || greska "korisnik $DBUSER ne može u bazu $BAZA"

# ---------------------------------------------------------------------------
korak "5/8 Podešavanja ($APP/server/.env)"
ENV=$APP/server/.env
if [[ ! -f $ENV ]]; then
  read -r -s -p "Wialon servisni token (vrednost TOKEN iz tvog lokalnog server/.env): " TOKEN; echo
  read -r -p "Wialon korisnici koji smeju da menjaju, odvojeni zarezom (prazno = svi): " ADMINI
  (umask 077; cat > $ENV <<EOF
PORT=$PORT
HOST=127.0.0.1
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=$DBUSER
DB_PASSWORD=$DBPASS
DB_NAME=$BAZA
WIALON_TOKEN=$TOKEN
AUTH_DISABLED=false
SESSION_SECRET=$(openssl rand -hex 32)
APP_URL=https://$DOMEN/
ADMINI=$ADMINI
INGEST_START=$(date +%F)
EOF
  )
  echo ".env napravljen"
else
  echo "već postoji - ne menjam (izmene: nano $ENV, pa pm2 reload ervbl)"
fi

# ---------------------------------------------------------------------------
korak "6/8 Build i pokretanje u pm2 (samo ervbl)"
if [[ -d $APP/.git ]]; then bash $APP/deploy/deploy.sh; else bash $APP/deploy/deploy.sh --bez-pull; fi
pm2 save
echo "ervbl u pm2; pm2-root.service ga diže posle restarta servera"

# ---------------------------------------------------------------------------
korak "7/8 Tomcat: https://$DOMEN -> 127.0.0.1:$PORT"
TV=$(grep -m1 -o 'Apache Tomcat Version [0-9]*' $TOMCAT/RELEASE-NOTES 2>/dev/null | awk '{print $4}')
TV=${TV:-9}
echo "Tomcat $TV"
M=https://repo1.maven.org/maven2
if (( TV >= 10 )); then PROXY_JAR=org/mitre/dsmiley/httpproxy/smiley-http-proxy-servlet/2.0/smiley-http-proxy-servlet-2.0.jar
else PROXY_JAR=org/mitre/dsmiley/httpproxy/smiley-http-proxy-servlet/1.12.1/smiley-http-proxy-servlet-1.12.1.jar; fi
LIB=$PROXY_DIR/ROOT/WEB-INF/lib
mkdir -p $LIB $PROXY_DIR/apps
for j in $PROXY_JAR \
         org/apache/httpcomponents/httpclient/4.5.13/httpclient-4.5.13.jar \
         org/apache/httpcomponents/httpcore/4.4.13/httpcore-4.4.13.jar \
         commons-logging/commons-logging/1.2/commons-logging-1.2.jar \
         commons-codec/commons-codec/1.11/commons-codec-1.11.jar; do
  [[ -f $LIB/$(basename $j) ]] || curl -fsSL -o $LIB/$(basename $j) $M/$j
done
cat > $PROXY_DIR/ROOT/WEB-INF/web.xml <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<web-app xmlns="http://xmlns.jcp.org/xml/ns/javaee" version="3.1">
  <servlet>
    <servlet-name>ervbl</servlet-name>
    <servlet-class>org.mitre.dsmiley.httpproxy.ProxyServlet</servlet-class>
    <init-param><param-name>targetUri</param-name><param-value>http://127.0.0.1:$PORT</param-value></init-param>
    <init-param><param-name>log</param-name><param-value>false</param-value></init-param>
    <init-param><param-name>forwardip</param-name><param-value>true</param-value></init-param>
    <init-param><param-name>http.socket.timeout</param-name><param-value>120000</param-value></init-param>
    <init-param><param-name>http.read.timeout</param-name><param-value>120000</param-value></init-param>
  </servlet>
  <servlet-mapping><servlet-name>ervbl</servlet-name><url-pattern>/*</url-pattern></servlet-mapping>
</web-app>
EOF
chmod -R a+rX $PROXY_DIR

SX=$TOMCAT/conf/server.xml
if grep -q "name=\"$DOMEN\"" $SX; then
  echo "Host $DOMEN već postoji u server.xml"
  RESTART=n
else
  BAK=$SX.pre-ervbl-$(date +%F-%H%M)
  cp -p $SX $BAK
  python3 - "$SX" "$DOMEN" "$PROXY_DIR" <<'PY'
import sys, xml.dom.minidom
p, d, pd = sys.argv[1:4]
s = open(p, encoding='utf-8').read()
blok = ('      <!-- ERVBLE (dodato skriptom deploy/mvps-install.sh) -->\n'
        '      <Host name="%s" appBase="%s/apps" unpackWARs="false" autoDeploy="false">\n'
        '        <Context path="" docBase="%s/ROOT" />\n'
        '      </Host>\n\n    ') % (d, pd, pd)
i = s.rindex('</Engine>')
novo = s[:i] + blok + s[i:]
xml.dom.minidom.parseString(novo.encode('utf-8'))   # pukne ako XML nije ispravan -> ništa se ne upisuje
open(p, 'w', encoding='utf-8').write(novo)
PY
  echo "Host dodat; stari server.xml sačuvan kao $BAK"
  RESTART=d
fi

tomcat_radi() {  # bilo kakav HTTP odgovor sa postojećeg sajta
  local c
  c=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 --resolve biblioteka.almaks.rs:443:127.0.0.1 https://biblioteka.almaks.rs/ || true)
  [[ $c != 000 ]]
}
if [[ $RESTART == d ]]; then
  echo "Za $DOMEN treba restart Tomcat-a: biblioteka, instalateri, nisgui... ne rade ~30-60 s."
  read -r -p "Restart Tomcat-a sada? [d/N] " ok
  if [[ $ok == d ]]; then
    systemctl restart tomcat
    for _ in $(seq 1 24); do sleep 5; tomcat_radi && break; done
    if ! tomcat_radi; then
      echo "Tomcat ne odgovara posle 2 min - vraćam stari server.xml"
      cp -p $BAK $SX; systemctl restart tomcat
      greska "Tomcat vraćen na staro stanje; pošalji: journalctl -u tomcat -n 80 i $TOMCAT/logs/catalina.out (kraj)"
    fi
    echo "Tomcat radi"
  else
    echo "Kasnije, u mirnom trenutku: systemctl restart tomcat"
  fi
fi

# ---------------------------------------------------------------------------
korak "8/8 Noćni backup baze (02:30, čuva 30 dana)"
{ crontab -l 2>/dev/null || true; } | grep -q 'ervbl/deploy/backup.sh' \
  || { { crontab -l 2>/dev/null || true; echo "30 2 * * * bash $APP/deploy/backup.sh"; } | crontab -; }
bash $APP/deploy/backup.sh && ls -lh /opt/ervbl-backup | tail -1

# ---------------------------------------------------------------------------
korak "Gotovo"
if curl -skf --max-time 10 --resolve $DOMEN:443:127.0.0.1 https://$DOMEN/api/auth/config >/dev/null; then
  echo "OK: https://$DOMEN radi"
else
  echo "https://$DOMEN još ne odgovara (Tomcat restart urađen? DNS?). ERVBLE lokalno: curl http://127.0.0.1:$PORT/api/auth/config"
fi
echo "Wialon Apps link: https://$DOMEN/"
echo "Ažuriranje kasnije: cd $APP && bash deploy/deploy.sh      Logovi: pm2 logs ervbl"
