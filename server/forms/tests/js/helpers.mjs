import * as openpgp from "../../webroot/js/vendor/openpgp.js";

/** Mesma redução que o servidor faz: chave primária, subchaves e assinaturas das subchaves. */
export function stripIdentity(publicKey) {
  const packets = new openpgp.PacketList();
  packets.push(publicKey.keyPacket);
  for (const subkey of publicKey.subkeys) packets.push(subkey.keyPacket, ...subkey.bindingSignatures);
  return openpgp.armor(openpgp.enums.armor.publicKey, packets.write());
}
