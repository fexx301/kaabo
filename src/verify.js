import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

// The sponsor countersigns only the exact transaction it built, and only once the recipient has signed it.
export function checkRecipientSignature({ signedXdr, expectedHash, recipient, passphrase }) {
  let tx;
  try { tx = TransactionBuilder.fromXDR(signedXdr, passphrase); } catch { throw Error("unreadable-transaction"); }
  if (tx.hash().toString("hex") !== expectedHash) throw Error("transaction-changed");
  const kp = Keypair.fromPublicKey(recipient);
  // SDK 17.5 exposes DecoratedSignature fields as properties (signature.value holds the bytes).
  if (!tx.signatures.some((d) => kp.verify(tx.hash(), Buffer.from(d.signature.value ?? d.signature())))) throw Error("missing-recipient-signature");
  return tx;
}

// Sign with those of our keys the transaction uses, as its source or an operation's. The ledger refuses spare signatures.
export function countersign(tx, keys) {
  const used = new Set([tx.source, ...tx.operations.map((o) => o.source)]);
  for (const kp of keys) if (used.has(kp.publicKey())) tx.sign(kp);
  return tx;
}
