/**
 * 统一的日志管理类
 * 提供模块化的日志输出，包含模块名称、错误信息等
 */
export enum LogLevel {
    DEBUG = 0,
    INFO = 1,
    WARN = 2,
    ERROR = 3,
}

export class Logger {
    private static instance: Logger;
    private level: LogLevel = LogLevel.INFO;

    private constructor() {}

    static getInstance(): Logger {
        if (!Logger.instance) {
            Logger.instance = new Logger();
        }
        return Logger.instance;
    }

    /**
     * 设置日志级别
     */
    setLevel(level: LogLevel): void {
        this.level = level;
    }

    /**
     * 创建模块日志器
     */
    module(moduleName: string): ModuleLogger {
        return new ModuleLogger(moduleName, this.level);
    }
}

/**
 * 模块日志器
 * 每个模块使用独立的日志器，自动包含模块名称
 */
export class ModuleLogger {
    constructor(
        private moduleName: string,
        private globalLevel: LogLevel
    ) {}

    /**
     * 格式化日志消息
     */
    private formatMessage(level: string, message: string, ...args: any[]): string {
        const timestamp = new Date().toISOString();
        const formattedArgs = args.length > 0 ? ' ' + args.map(arg => 
            typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)
        ).join(' ') : '';
        return `[${timestamp}] [${this.moduleName}] [${level}] ${message}${formattedArgs}`;
    }

    /**
     * 调试日志
     */
    debug(message: string, ...args: any[]): void {
        if (this.globalLevel <= LogLevel.DEBUG) {
            console.log(this.formatMessage('DEBUG', message, ...args));
        }
    }

    /**
     * 信息日志
     */
    info(message: string, ...args: any[]): void {
        if (this.globalLevel <= LogLevel.INFO) {
            console.log(this.formatMessage('INFO', message, ...args));
        }
    }

    /**
     * 警告日志
     */
    warn(message: string, ...args: any[]): void {
        if (this.globalLevel <= LogLevel.WARN) {
            console.warn(this.formatMessage('WARN', message, ...args));
        }
    }

    /**
     * 错误日志
     */
    error(message: string, error?: Error | any, ...args: any[]): void {
        if (this.globalLevel <= LogLevel.ERROR) {
            const errorInfo = error instanceof Error 
                ? `\n  错误: ${error.message}\n  堆栈: ${error.stack}`
                : error ? `\n  错误详情: ${JSON.stringify(error, null, 2)}` : '';
            console.error(this.formatMessage('ERROR', message, ...args) + errorInfo);
        }
    }

    /**
     * 成功日志（INFO 级别）
     */
    success(message: string, ...args: any[]): void {
        this.info(message, ...args);
    }

    /**
     * 进度日志（INFO 级别）
     */
    progress(message: string, ...args: any[]): void {
        this.info(message, ...args);
    }
}
