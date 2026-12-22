from pathlib import Path

from py65.devices.mpu6502 import MPU


root = Path(__file__).resolve().parent
packed = (root / "bomb-runner-packed-unverified.bin").read_bytes()
load_address = 0x0801
if len(packed) != 6104:
    raise ValueError(f"Expected 6104 packed bytes, got {len(packed)}")

memory = [0] * 0x10000
memory[load_address : load_address + len(packed)] = packed
end_address = load_address + len(packed)
memory[0xAE] = end_address & 0xFF
memory[0xAF] = end_address >> 8
cpu = MPU(memory=memory, pc=0x080E)

for instruction_count in range(10_000_000):
    if cpu.pc == 0x0898:
        break
    cpu.step()
else:
    raise RuntimeError(f"Unpacker did not finish; PC=${cpu.pc:04X}")

source = memory[0xAE] | memory[0xAF] << 8
destination = memory[0xAC] | memory[0xAD] << 8
if source != 0x09D7 or destination != 0xE77C:
    raise RuntimeError(f"Unexpected first-stage pointers: ${source:04X}, ${destination:04X}")

stage1_output = bytes(memory[0xE77C:0x10000])
print(f"Instructions: {instruction_count}; source: ${source:04X}; destination: ${destination:04X}")
print(f"First stage: {len(stage1_output)} bytes at $E77C-$FFFF")

for instruction_count in range(20_000_000):
    if cpu.pc == 0xA474:
        break
    opcode = memory[cpu.pc]
    if opcode == 0xB3:
        pointer = memory[(cpu.pc + 1) & 0xFFFF]
        address = (memory[pointer] | memory[(pointer + 1) & 0xFF] << 8) + cpu.y
        cpu.a = cpu.x = memory[address & 0xFFFF]
        cpu.FlagsNZ(cpu.a)
        cpu.pc = (cpu.pc + 2) & 0xFFFF
    elif cpu.disassemble[opcode][0] == "???" or opcode == 0:
        raise RuntimeError(f"Unsupported opcode ${opcode:02X} at ${cpu.pc:04X}")
    else:
        cpu.step()
else:
    raise RuntimeError(f"Second stage did not finish; PC=${cpu.pc:04X}")

source = memory[0xAC] | memory[0xAD] << 8
destination = memory[0xAE] | memory[0xAF] << 8
if source != 0 or destination != 0x2380:
    raise RuntimeError(f"Unexpected second-stage pointers: ${source:04X}, ${destination:04X}")

output = bytes(memory[load_address:destination])
level_table = 0x2340 - 0x427
level_pointers = [memory[address] | memory[address + 1] << 8 for address in range(level_table, level_table + 32, 2)]
if any(not 0x2360 <= pointer <= 0x27A4 for pointer in level_pointers):
    raise RuntimeError(f"Invalid relocated level pointers: {level_pointers}")
print(f"Second stage: {instruction_count} instructions; source: ${source:04X}; end: ${destination:04X}")
print(f"Second stage: {len(output)} bytes at ${load_address:04X}-${destination - 1:04X}")

cpu.pc = 0x080D
for instruction_count in range(1_000_000):
    if cpu.pc == 0x084A:
        break
    opcode = memory[cpu.pc]
    if cpu.disassemble[opcode][0] == "???" or opcode == 0:
        raise RuntimeError(f"Unsupported startup opcode ${opcode:02X} at ${cpu.pc:04X}")
    cpu.step()
else:
    raise RuntimeError(f"Game relocation did not finish; PC=${cpu.pc:04X}")

original = output[0x0C80 - load_address : 0x237E - load_address]
if bytes(memory[0x10A7:0x27A5]) != original:
    raise RuntimeError("Relocated game bytes do not match the unpacked program")
if bytes(memory[0x8000:0x8009]) != output[0x0850 - load_address : 0x0859 - load_address]:
    raise RuntimeError("Startup stub at $8000 does not match the unpacked program")

for level_number, pointer in enumerate(level_pointers, 1):
    cursor = pointer + 20
    bomb_count = 0
    for section in ("bombs", "platforms"):
        while True:
            if cursor > 0x27A4:
                raise RuntimeError(f"Level {level_number}: unterminated {section}")
            count = memory[cursor]
            cursor += 1
            if count == 0xFF:
                break
            if cursor + 1 > 0x27A4 or not count & 0x7F:
                raise RuntimeError(f"Level {level_number}: invalid {section} record")
            column, row = memory[cursor : cursor + 2]
            cursor += 2
            length = count & 0x7F
            spacing = 2 if section == "bombs" else 1
            end_column = column + (0 if count & 0x80 else spacing * (length - 1))
            end_row = row + (spacing * (length - 1) if count & 0x80 else 0)
            max_column, max_row = (28, 23) if section == "bombs" else (29, 24)
            if column < 1 or row < 1 or end_column > max_column or end_row > max_row:
                raise RuntimeError(f"Level {level_number}: {section} extend outside the playfield")
            if section == "bombs":
                bomb_count += length
    if bomb_count != 25:
        raise RuntimeError(f"Level {level_number}: expected 25 bombs, got {bomb_count}")

(root / "bomb-runner-unpacked-stage1-unverified.bin").write_bytes(stage1_output)
(root / "bomb-runner-unpacked-unverified.bin").write_bytes(output)
(root / "bomb-runner-unpacked-unverified.prg").write_bytes(bytes((1, 8)) + output)
(root / "bomb-runner-relocated-memory-unverified.bin").write_bytes(bytes(memory))
print(f"Relocation: {instruction_count} instructions; copied $0C80-$237D to $10A7-$27A4")
print("Validated 16 level records and wrote a 64 KiB memory image before the call to $221C")