// ignore_for_file: avoid_relative_lib_imports

import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter_test/flutter_test.dart';

import '../lib/features/firebase_auth.dart';

void main() {
  test('Firebase REST adapter completes email verification, refresh and reset locally', () async {
    final auth = FirebaseAuth(
      apiKey: 'fixture-emulator',
      emulator: Uri.parse('http://127.0.0.1:9099'),
    );
    final transport = HttpClient();
    addTearDown(auth.close);
    addTearDown(() => transport.close(force: true));
    final nonce = List.generate(
      20,
      (_) => Random.secure().nextInt(16).toRadixString(16),
    ).join();
    final email = '$nonce@example.invalid';
    final password = 'initial-$nonce';
    final tokens = await auth.register(email, password);
    await auth.requestVerification(tokens.idToken);

    Future<String> actionCode(String type) async {
      final request = await transport.getUrl(
        Uri.parse(
          'http://127.0.0.1:9099/emulator/v1/projects/demo-foundation-auth/oobCodes',
        ),
      );
      final reply = await request.close();
      expect(reply.statusCode, 200);
      final data = jsonDecode(
        await reply.transform(utf8.decoder).join(),
      ) as Map<String, Object?>;
      final codes = (data['oobCodes'] as List).cast<Map<String, Object?>>();
      return codes.singleWhere(
            (code) => code['email'] == email && code['requestType'] == type,
          )['oobCode']
          as String;
    }

    await auth.verifyEmail(await actionCode('VERIFY_EMAIL'));
    final login = await auth.signIn(email, password);
    final refreshed = await auth.refresh(login.refreshToken);
    expect(refreshed.idToken, isNotEmpty);
    await auth.requestPasswordReset(email);
    final next = 'replaced-$nonce';
    await auth.resetPassword(await actionCode('PASSWORD_RESET'), next);
    await expectLater(
      auth.signIn(email, password),
      throwsA(isA<FirebaseAuthError>()),
    );
    expect((await auth.signIn(email, next)).idToken, isNotEmpty);
  });
}
