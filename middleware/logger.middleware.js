export function requestLogger(req, res, next) {
  const start = performance.now();

  res.on('finish', () => {
    const durationMs = Number((performance.now() - start).toFixed(1));
    const userId = req.user?.id ?? 'anonymous';
    const timestamp = new Date().toISOString();

    console.log(
      `[${timestamp}] ${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs}ms user=${userId}`
    );
  });

  next();
}
