# Mirex Security Specification

## 1. Data Invariants
1. **User Isolation & PII Segregation**: `/users/{userId}` stores only public display metadata (`displayName`, `about`, `photoUrl`, `isOnline`, `lastSeen`). Sensitive PII (`email`, `phone`, `settings`) lives strictly in `/users/{userId}/private/info` and `/users/{userId}/contacts/{contactId}`, accessible solely to `request.auth.uid == userId`.
2. **Conversation Membership Gate**: No user can read, list, create, or update messages or member records under `/conversations/{conversationId}/messages/*` unless `request.auth.uid` is present in the parent `/conversations/{conversationId}.participantIds` array.
3. **Immutable Ownership & Timestamps**: `creatorId`, `ownerId`, `authorId`, `hostId`, `senderId`, and `createdAt` cannot be spoofed at creation (`== request.auth.uid`, `== request.time`) and are immutable on update.
4. **Call Terminal State Locking**: Once a `/calls/{callId}` document transitions to `status == 'ended'`, no client can revert `status`, modify `activeParticipantIds`, or inject new signaling payloads.
5. **Bounded Arrays & String Size Limits**: All participant/viewer arrays are strictly capped (`<= 50` for chats/statuses, `<= 20` for calls) and all strings enforce explicit `.size()` bounds to prevent Denial-of-Wallet resource exhaustion.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on User Profile**: `{ uid: "u1", displayName: "Bob", isAdmin: true, ... }` -> Rejected (`keys().hasOnly(...)`).
2. **Cross-Owner Contact Creation**: Creating `/users/victim/contacts/c1` with `ownerId: "attacker"` -> Rejected (`isOwner(userId)` + `ownerId == request.auth.uid`).
3. **PII Snooping**: Reading `/users/victim/private/info` as `"attacker"` -> Rejected (`isOwner(userId)`).
4. **Unverified Email Write**: Creating a message with `request.auth.token.email_verified == false` -> Rejected (`isVerified()`).
5. **Blanket List Query on Conversations**: Listing `/conversations` without `where('participantIds', 'array-contains', uid)` -> Rejected (`request.auth.uid in existing().participantIds`).
6. **Spoofed Message Sender**: Creating `/conversations/c1/messages/m1` with `senderId: "otherUser"` -> Rejected (`senderId == request.auth.uid`).
7. **Non-Member Message Injection**: Sending a message into `/conversations/c1/messages/m1` when not in `c1.participantIds` -> Rejected (Master Gate `get()`).
8. **ID Poisoning**: Creating `/calls/<1500-char-invalid-id>` -> Rejected (`isValidId(callId)`).
9. **Client Timestamp Backdating**: Creating a message with `createdAt: Timestamp(2020-01-01)` -> Rejected (`createdAt == request.time`).
10. **Terminal Call Re-activation**: Updating a call where `existing().status == 'ended'` back to `status: 'active'` -> Rejected (terminal state lock).
11. **Oversized Payload / Denial of Wallet**: Sending a message with `text` > 2000 chars or `participantIds` > 50 items -> Rejected (`.size()` bounds).
12. **Signal Hijacking**: Creating a WebRTC signal in `/calls/call1/signals/s1` with `fromUid: "victim"` or while not a call participant -> Rejected (`fromUid == request.auth.uid` and Master Gate `get()`).
