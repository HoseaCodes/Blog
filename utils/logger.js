import winston from "winston";

// One shared winston logger. It writes to stdout, which is what `fly logs`
// shows; the old file at ./logs/allLogs.log only lived on the machine and was
// lost on every deploy. Local development also keeps the file. Tests stay
// quiet so their output isn't buried.
const isProduction = process.env.NODE_ENV === "production";
const isTest = process.env.NODE_ENV === "test";

const line = winston.format.printf(
  ({ timestamp, level, message, service }) =>
    `${timestamp} | ${level} | ${message} | From: ${service}`
);

const transports = [new winston.transports.Console({ silent: isTest })];
if (!isProduction && !isTest) {
  transports.push(new winston.transports.File({ filename: "./logs/allLogs.log" }));
}

const base = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  format: winston.format.combine(winston.format.timestamp(), line),
  transports,
});

// Errors are often passed as Error objects; keep their stack, not "[object Object]".
const text = (message) => {
  if (message instanceof Error) return message.stack || message.message;
  if (typeof message === "string") return message;
  try {
    return JSON.stringify(message);
  } catch {
    return String(message);
  }
};

// Same interface as before: new Logger("articles").info("..."), .error(err).
class CustomLogger {
  constructor(service) {
    this.service = service;
    this.log_data = null;
  }

  setLogData(log_data) {
    this.log_data = log_data;
  }

  info(message) {
    base.info(text(message), { service: this.service });
  }

  debug(message) {
    base.debug(text(message), { service: this.service });
  }

  warn(message) {
    base.warn(text(message), { service: this.service });
  }

  error(message) {
    base.error(text(message), { service: this.service });
  }
}

export default CustomLogger;
