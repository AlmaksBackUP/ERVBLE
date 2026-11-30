-- ERV BLE šema (v4). Može da se pokreće više puta: dodaje samo ono što fali.
CREATE DATABASE IF NOT EXISTS almaks_erv_bla CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE almaks_erv_bla;

CREATE TABLE IF NOT EXISTS smene (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  naziv           VARCHAR(100) NOT NULL,
  pocetak         TIME NOT NULL,
  kraj            TIME NOT NULL                COMMENT 'ako je <= pocetak, smena prelazi u sledeći dan',
  zatvaranje      TIME NULL                    COMMENT 'auto odjava kad postoji samo dolazak; NULL = kraj radnog dana',
  tolerancija_min INT NOT NULL DEFAULT 5       COMMENT 'kašnjenje do ovoliko minuta se ne računa',
  radni_dani      VARCHAR(20) NOT NULL DEFAULT '1,2,3,4,5' COMMENT '1=pon ... 7=ned',
  podrazumevana   TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS grupe (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  naziv     VARCHAR(100) NOT NULL UNIQUE,
  smena_id  INT NULL,
  CONSTRAINT fk_grupe_smena FOREIGN KEY (smena_id) REFERENCES smene(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS radnici (
  rfid       VARCHAR(64) NOT NULL PRIMARY KEY,
  ime        VARCHAR(128) NULL,
  izvor      ENUM('auto','wialon','rucno') NOT NULL DEFAULT 'auto' COMMENT 'rucno = ne prepisuje se iz Wialona',
  smena_id   INT NULL COMMENT 'pojedinačna smena, ima prednost nad smenom grupe',
  grupa_id   INT NULL,
  aktivan    TINYINT(1) NOT NULL DEFAULT 1,
  azurirano  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_radnici_smena FOREIGN KEY (smena_id) REFERENCES smene(id) ON DELETE SET NULL,
  CONSTRAINT fk_radnici_grupa FOREIGN KEY (grupa_id) REFERENCES grupe(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS uredjaji (
  unit_id    BIGINT NOT NULL PRIMARY KEY,
  naziv      VARCHAR(255) NULL,
  aktivan    TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'sa aktivnih se čitaju poruke',
  azurirano  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ingest_stanje (
  unit_id       BIGINT NOT NULL PRIMARY KEY,
  obradjeno_do  INT NOT NULL COMMENT 'unix: poruke pre ovoga su pročitane',
  azurirano     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Neprekidno prisustvo RFID-a kod čitača. Javljanja na razmaku <= SEGMENT_PAUZA_SEC su jedan red.
CREATE TABLE IF NOT EXISTS segmenti (
  id       BIGINT AUTO_INCREMENT PRIMARY KEY,
  rfid     VARCHAR(64) NOT NULL,
  unit_id  BIGINT NOT NULL,
  pocetak  INT NOT NULL COMMENT 'unix UTC',
  kraj     INT NOT NULL COMMENT 'unix UTC',
  KEY ix_rfid (rfid, pocetak),
  KEY ix_unit (unit_id, kraj),
  KEY ix_kraj (kraj)
) ENGINE=InnoDB;

-- v4: stanje čitača
ALTER TABLE uredjaji ADD COLUMN IF NOT EXISTS poslednja_poruka INT NULL COMMENT 'unix poslednje poruke čitača';
ALTER TABLE uredjaji ADD COLUMN IF NOT EXISTS baterija DECIMAL(6,3) NULL COMMENT 'napon baterije (V) iz poslednje poruke';

-- v4: službeni put / bolovanje (unosi se u aplikaciji)
CREATE TABLE IF NOT EXISTS odsustva (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  rfid       VARCHAR(64) NOT NULL,
  vrsta      ENUM('sluzbeni_put','bolovanje') NOT NULL,
  datum_od   DATE NOT NULL,
  datum_do   DATE NOT NULL,
  napomena   TEXT NULL COMMENT 'gde, prevoz, ...',
  uneo       VARCHAR(128) NULL,
  azurirano  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_odsustva (rfid, datum_od, datum_do),
  CONSTRAINT fk_odsustva_radnik FOREIGN KEY (rfid) REFERENCES radnici(rfid) ON DELETE CASCADE
) ENGINE=InnoDB;

-- v4: državni praznici (auto se računaju za svaku godinu) i firmini neradni dani (rucno)
CREATE TABLE IF NOT EXISTS praznici (
  datum    DATE NOT NULL PRIMARY KEY,
  naziv    VARCHAR(128) NOT NULL,
  izvor    ENUM('auto','rucno') NOT NULL DEFAULT 'rucno',
  aktivan  TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- v4: opšta podešavanja
CREATE TABLE IF NOT EXISTS podesavanja (
  kljuc     VARCHAR(64) NOT NULL PRIMARY KEY,
  vrednost  VARCHAR(255) NULL
) ENGINE=InnoDB;
INSERT IGNORE INTO podesavanja (kljuc, vrednost) VALUES ('praznici_neradni', '1');

INSERT INTO smene (id, naziv, pocetak, kraj, zatvaranje, podrazumevana) VALUES
  (1, 'Prva smena',  '08:00:00', '16:00:00', NULL, 1),
  (2, 'Druga smena', '14:00:00', '22:00:00', NULL, 0),
  (3, 'Treća smena', '22:00:00', '10:00:00', '12:00:00', 0)
ON DUPLICATE KEY UPDATE id = id;
