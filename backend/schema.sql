-- OttoPilot MySQL schema (slides 11-12). Run: mysql -u root < schema.sql
CREATE DATABASE IF NOT EXISTS ottopilot;
USE ottopilot;

CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100),
  email_address VARCHAR(255) UNIQUE,
  password VARCHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  trip_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT,
  country VARCHAR(100), city VARCHAR(100), departing_from VARCHAR(150),
  start_date DATE, end_date DATE, num_days INT,
  budget DECIMAL(10,2) NOT NULL DEFAULT 0,
  vibe TEXT,              -- interests | activities | food | notes
  status VARCHAR(20) DEFAULT 'draft',
  booking_url VARCHAR(500),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS trip_items (
  item_id INT AUTO_INCREMENT PRIMARY KEY,
  trip_id INT,
  day_number INT,
  item_type VARCHAR(20),          -- flight | hotel | activity | restaurant
  item_name VARCHAR(255), description TEXT, time_of_day VARCHAR(20),
  cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  price_level TINYINT,            -- 1-4 = $ to $$$$
  address VARCHAR(255), link VARCHAR(500),
  departure_time VARCHAR(40), arrival_time VARCHAR(40),
  FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS agent_steps (
  step_id INT AUTO_INCREMENT PRIMARY KEY,
  trip_id INT, step_number INT, label VARCHAR(100), detail VARCHAR(500),
  FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
  message_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT, trip_id INT, sender VARCHAR(10), content TEXT,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE
);
