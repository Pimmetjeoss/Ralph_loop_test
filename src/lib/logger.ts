/**
 * Log levels ordered by severity.
 */
export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
}

/**
 * Structured log entry format.
 */
export interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
  context?: Record<string, unknown>;
}

/**
 * Logger configuration options.
 */
export interface LoggerOptions {
  minLevel?: LogLevel;
  pretty?: boolean;
}

/**
 * Structured logger for application logging.
 * Outputs JSON-formatted logs to stdout/stderr with timestamp and level.
 */
export class Logger {
  private readonly minLevel: LogLevel;
  private readonly pretty: boolean;

  constructor(options: LoggerOptions = {}) {
    this.minLevel = options.minLevel ?? LogLevel.INFO;
    this.pretty = options.pretty ?? false;
  }

  /**
   * Logs a debug message.
   */
  debug(message: string, context?: Record<string, unknown>): void {
    this.log(LogLevel.DEBUG, message, context);
  }

  /**
   * Logs an info message.
   */
  info(message: string, context?: Record<string, unknown>): void {
    this.log(LogLevel.INFO, message, context);
  }

  /**
   * Logs a warning message.
   */
  warn(message: string, context?: Record<string, unknown>): void {
    this.log(LogLevel.WARN, message, context);
  }

  /**
   * Logs an error message.
   */
  error(message: string, context?: Record<string, unknown>): void {
    this.log(LogLevel.ERROR, message, context);
  }

  /**
   * Internal log method that formats and outputs the log entry.
   */
  private log(
    level: LogLevel,
    message: string,
    context?: Record<string, unknown>
  ): void {
    if (level < this.minLevel) {
      return;
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: LogLevel[level],
      message,
    };

    if (context && Object.keys(context).length > 0) {
      entry.context = context;
    }

    const output = this.pretty
      ? JSON.stringify(entry, null, 2)
      : JSON.stringify(entry);

    if (level >= LogLevel.ERROR) {
      console.error(output);
    } else {
      console.log(output);
    }
  }
}

// Default logger instance
let defaultLogger: Logger | null = null;

/**
 * Gets the default logger instance, creating it if necessary.
 */
export function getLogger(): Logger {
  if (!defaultLogger) {
    defaultLogger = new Logger({
      minLevel:
        process.env.LOG_LEVEL === 'debug' ? LogLevel.DEBUG : LogLevel.INFO,
      pretty: process.env.NODE_ENV !== 'production',
    });
  }
  return defaultLogger;
}

/**
 * Sets the default logger instance. Useful for testing.
 */
export function setLogger(logger: Logger): void {
  defaultLogger = logger;
}

/**
 * Resets the default logger. Useful for testing.
 */
export function resetLogger(): void {
  defaultLogger = null;
}

/**
 * Convenience function to create a child logger with additional context.
 */
export function createLogger(options?: LoggerOptions): Logger {
  return new Logger(options);
}
