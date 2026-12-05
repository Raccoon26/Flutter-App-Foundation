import 'dart:async';

abstract interface class PushPlatform {
  Future<bool> authorized({required bool request});
  Future<void> startRegistration();
  Stream<void> get invalidations;
  Stream<String> get refreshes;
  Stream<String> get routes;
  Future<void> disable();
  Future<void> openSettings();
}

class PushLifecycle {
  PushLifecycle({
    required this.platform,
    required this.register,
    required this.remove,
    required this.resolve,
    required this.onDestination,
    required this.onError,
  }) {
    _changes = platform.refreshes.listen((token) {
      _report(
        _serial(() async {
          if (!_closed &&
              _enabled &&
              await platform.authorized(request: false)) {
            await register(token);
          }
        }),
      );
    }, onError: onError);
    _invalidated = platform.invalidations.listen((_) {
      _report(
        _serial(() async {
          if (_enabled) await remove();
        }),
      );
    }, onError: onError);
    _routes = platform.routes.listen((route) {
      _report(
        _serial(() async {
          if (!_enabled) {
            _pendingRoute = route;
          } else {
            await _open(route);
          }
        }),
      );
    }, onError: onError);
  }

  final PushPlatform platform;
  final Future<void> Function(String) register;
  final Future<void> Function() remove;
  final Future<int?> Function(String) resolve;
  final void Function(int) onDestination;
  final void Function(Object, StackTrace) onError;
  late final StreamSubscription<String> _changes, _routes;
  late final StreamSubscription<void> _invalidated;
  String? _pendingRoute;
  Future<void> _pending = Future.value();
  bool _enabled = false, _closed = false;

  Future<void> _serial(Future<void> Function() action) {
    final next = _pending.then((_) => action());
    _pending = next.then<void>((_) {}, onError: (Object _, StackTrace _) {});
    return next;
  }

  Future<void> enable() => _sync(request: true, restore: false);

  /// Restore a preference previously granted by the user without prompting.
  Future<void> restoreOptIn() => _sync(request: false, restore: true);

  /// Recheck after resuming from Settings and retry when APNs is ready.
  Future<void> resume() => _sync(request: false, restore: false);

  Future<void> _sync({required bool request, required bool restore}) =>
      _serial(() async {
        if (_closed || (!request && !restore && !_enabled)) return;
        if (!await platform.authorized(request: request)) {
          if (_enabled) await _disable();
          return;
        }
        _enabled = true;
        await platform.startRegistration();
        final route = _pendingRoute;
        _pendingRoute = null;
        if (route != null) await _open(route);
      });

  Future<void> _open(String route) async {
    final id = await resolve(route);
    if (!_closed && _enabled && id != null) onDestination(id);
  }

  Future<void> disable() => _serial(_disable);

  Future<void> _disable() async {
    _enabled = false;
    _pendingRoute = null;
    try {
      await remove();
    } finally {
      await platform.disable();
    }
  }

  Future<void> close() async {
    if (_closed) return;
    _closed = true;
    await _changes.cancel();
    await _routes.cancel();
    await _invalidated.cancel();
    if (_enabled) await disable();
  }

  void _report(Future<void> task) => unawaited(task.catchError(onError));
}
