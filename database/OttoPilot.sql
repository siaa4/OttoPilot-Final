CREATE SCHEMA ottopilot;

CREATE TABLE ottopilot.users (
    user_id int AUTO_INCREMENT,
    full_name varchar(255),
    email_address varchar(255) UNIQUE,
    password varchar(255) NOT NULL,
    PRIMARY KEY(user_id)
);

CREATE TABLE ottopilot.trips (
    trip_id int AUTO_INCREMENT,
    user_id int,
    country varchar(255),
    city varchar(255),
    departing_from varchar(255),
    start_date DATE,
    end_date DATE,
    num_days int,
    budget DECIMAL(10, 2) NOT NULL DEFAULT 0,
    vibe varchar(255),
    status varchar(20) DEFAULT 'draft',
    booking_url varchar(500),
    PRIMARY KEY(trip_id),
    FOREIGN KEY(user_id) REFERENCES ottopilot.users(user_id) ON DELETE CASCADE,
    CHECK (status IN ('draft', 'planned'))
);

CREATE TABLE ottopilot.trip_items (
    item_id int AUTO_INCREMENT,
    trip_id int,
    day_number int,
    item_type varchar(20),
    item_name varchar(255),
    description varchar(500),
    time_of_day varchar(50),
    cost DECIMAL(10, 2) NOT NULL DEFAULT 0,
    price_level int,
    address varchar(255),
    link varchar(500),
    departure_time DATETIME,
    arrival_time DATETIME,
    PRIMARY KEY(item_id),
    FOREIGN KEY(trip_id) REFERENCES ottopilot.trips(trip_id) ON DELETE CASCADE,
    CHECK (item_type IN ('flight', 'hotel', 'restaurant', 'activity')),
    CHECK (price_level BETWEEN 1 AND 4)
);

CREATE TABLE ottopilot.agent_steps (
    step_id int AUTO_INCREMENT,
    trip_id int,
    step_number int,
    label varchar(255),
    detail varchar(500),
    PRIMARY KEY(step_id),
    FOREIGN KEY(trip_id) REFERENCES ottopilot.trips(trip_id) ON DELETE CASCADE
);

CREATE TABLE ottopilot.messages (
    message_id int AUTO_INCREMENT,
    user_id int,
    trip_id int,
    sender varchar(10),
    content TEXT,
    PRIMARY KEY(message_id),
    FOREIGN KEY(user_id) REFERENCES ottopilot.users(user_id) ON DELETE CASCADE,
    FOREIGN KEY(trip_id) REFERENCES ottopilot.trips(trip_id) ON DELETE CASCADE,
    CHECK (sender IN ('user', 'otter'))
);