import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'community.dart';
import 'firebase_auth.dart';
import 'member_session.dart';

Widget firebaseCommunityPage(BuildContext context) =>
    const CommunityPage(identity: _identity);

CommunityIdentity? _identity(String namespace) {
  const apiKey = String.fromEnvironment('FOUNDATION_FIREBASE_API_KEY');
  const origin = String.fromEnvironment('FOUNDATION_API_ORIGIN');
  const devEmulator =
      kDebugMode && bool.fromEnvironment('FOUNDATION_FIREBASE_EMULATOR');
  if (origin.isEmpty || (!devEmulator && apiKey.isEmpty)) return null;
  final host = defaultTargetPlatform == TargetPlatform.android
      ? '10.0.2.2'
      : '127.0.0.1';
  final auth = FirebaseAuth(
    apiKey: devEmulator ? 'foundation-emulator' : apiKey,
    emulator: devEmulator ? Uri.parse('http://$host:9099') : null,
  );
  final session = MemberSession(
    origin: Uri.parse(origin),
    firebase: auth,
    namespace: namespace,
  );
  return (
    api: session.client,
    restore: session.restore,
    signIn: session.signIn,
    logout: () => session.logout(),
    account: () => session.account,
    close: session.close,
  );
}
