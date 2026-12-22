export function requestLogger(req, res, next) {
  const start = performance.now();

  res.on('finish', () => {
    const durationMs = Number((performance.now() - start).toFixed(1));
    const userId = req.user?.id ?? 'anonymous';
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs}ms user=${userId}`
    );
  });

  next();
}
