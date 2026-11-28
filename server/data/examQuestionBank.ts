import type { CertExamTrack } from '../../shared/certificationExams';

export interface ServerExamQuestion {
  id: string;
  track: 'ccna' | 'aplus';
  domain: string;
  difficulty: 'Associate' | 'Core' | 'Applied';
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const CCNA_EXAM_BANK: ServerExamQuestion[] = [
  {
    id: 'ccna-01',
    track: 'ccna',
    domain: 'Network Fundamentals',
    difficulty: 'Associate',
    prompt:
      'A branch office requires 58 usable host IPv4 addresses on a single VLAN subnet without wasting excessive address space. Which subnet mask should be assigned?',
    options: [
      '255.255.255.224 (/27)',
      '255.255.255.192 (/26)',
      '255.255.255.240 (/28)',
      '255.255.255.128 (/25)',
    ],
    correctIndex: 1,
    explanation:
      'A /26 mask (255.255.255.192) provides 64 total addresses and 62 usable host addresses (2^6 - 2 = 62), which satisfies 58 hosts while a /27 only provides 30.',
  },
  {
    id: 'ccna-02',
    track: 'ccna',
    domain: 'Network Fundamentals',
    difficulty: 'Core',
    prompt:
      'Which IPv6 address type is automatically generated on every IPv6-enabled router interface using the FE80::/10 prefix and is never routed beyond the local link?',
    options: [
      'Unique Local Address (ULA)',
      'Global Unicast Address (GUA)',
      'Link-Local Unicast Address',
      'Solicited-Node Multicast Address',
    ],
    correctIndex: 2,
    explanation:
      'Link-local addresses (FE80::/10) are mandatory on IPv6 interfaces for neighbor discovery and routing protocol next-hop communication on the local segment only.',
  },
  {
    id: 'ccna-03',
    track: 'ccna',
    domain: 'Network Access & Switching',
    difficulty: 'Core',
    prompt:
      'Two Catalyst switches are linked via an 802.1Q trunk. SW1 uses Native VLAN 10 while SW2 uses Native VLAN 99. What operational issue occurs first?',
    options: [
      'All tagged VLANs are immediately dropped on both switches',
      'CDP logs a native VLAN mismatch and untagged frames leak between VLAN 10 and VLAN 99',
      'STP disables every access port across both switches',
      'LACP suspends the physical link automatically',
    ],
    correctIndex: 1,
    explanation:
      '802.1Q sends native VLAN traffic untagged. A mismatch causes untagged frames sent from VLAN 10 on SW1 to be placed into VLAN 99 on SW2 and triggers CDP mismatch alerts.',
  },
  {
    id: 'ccna-04',
    track: 'ccna',
    domain: 'Network Access & Switching',
    difficulty: 'Applied',
    prompt:
      'An engineer configures "channel-group 1 mode active" on SW-Core and "channel-group 1 mode on" on SW-Dist. What happens to the EtherChannel?',
    options: [
      'LACP negotiates normally because active initiates frames',
      'PAgP falls back to auto mode',
      'The EtherChannel fails to form because active requires LACP passive or active on the peer',
      'Both ports forward independently in half-duplex',
    ],
    correctIndex: 2,
    explanation:
      '"mode active" uses LACP negotiation whereas "mode on" forces static EtherChannel without LACP frames, resulting in a mismatched bundle.',
  },
  {
    id: 'ccna-05',
    track: 'ccna',
    domain: 'Network Access & Switching',
    difficulty: 'Core',
    prompt:
      'In Rapid PVST+ (802.1w), which switch port role provides a pre-computed backup path toward the root bridge that is ready for immediate failover without listening/learning delays?',
    options: [
      'Designated Port',
      'Alternate Port',
      'Edge PortFast',
      'Blocking Disabled Port',
    ],
    correctIndex: 1,
    explanation:
      'In RSTP/Rapid PVST+, an Alternate port receives superior BPDUs from another switch and serves as an immediate standby path to the Root Bridge.',
  },
  {
    id: 'ccna-06',
    track: 'ccna',
    domain: 'IP Connectivity & Routing',
    difficulty: 'Core',
    prompt:
      'A router learns 10.20.4.0/24 from OSPF (AD 110), 10.20.4.0/24 from EIGRP internal (AD 90), and 10.20.0.0/16 via a static route (AD 1) toward 172.16.1.1. When forwarding a packet to 10.20.4.55, which route is selected?',
    options: [
      'The static route 10.20.0.0/16 because AD 1 is lowest',
      'The EIGRP route 10.20.4.0/24 because longest prefix match wins first, then AD 90 beats OSPF AD 110',
      'The OSPF route 10.20.4.0/24 because OSPF uses cost metrics',
      'Traffic is load-balanced across EIGRP and static routes',
    ],
    correctIndex: 1,
    explanation:
      'Routers always evaluate longest prefix match (/24 before /16) first, then break ties on the exact same prefix using Administrative Distance (EIGRP 90 < OSPF 110).',
  },
  {
    id: 'ccna-07',
    track: 'ccna',
    domain: 'IP Connectivity & Routing',
    difficulty: 'Applied',
    prompt:
      'Two OSPFv2 routers connected across a GigabitEthernet segment are stuck in EXSTART/EXCHANGE state. Which mismatch most commonly causes this condition?',
    options: [
      'Different OSPF process IDs',
      'Mismatched interface MTU sizes between the neighbors',
      'Different router hostnames',
      'Missing passive-interface default command',
    ],
    correctIndex: 1,
    explanation:
      'OSPF checks MTU in Database Description (DBD) packets during EXSTART/EXCHANGE. An MTU mismatch prevents adjacency completion.',
  },
  {
    id: 'ccna-08',
    track: 'ccna',
    domain: 'IP Connectivity & Routing',
    difficulty: 'Associate',
    prompt:
      'Which command verifies whether router-on-a-stick subinterfaces are properly configured with 802.1Q VLAN encapsulation and IP addresses?',
    options: [
      'show ip protocols',
      'show vlans',
      'show running-config interface g0/0.20 and show ip interface brief',
      'show cdp neighbors detail',
    ],
    correctIndex: 2,
    explanation:
      'Inspecting the subinterface config confirms "encapsulation dot1Q <vlan>" while "show ip interface brief" confirms Layer 1/Layer 2 status and assigned gateway IP.',
  },
  {
    id: 'ccna-09',
    track: 'ccna',
    domain: 'IP Services & Security',
    difficulty: 'Core',
    prompt:
      'An administrator configures DHCP Snooping on an access switch. Which port state must be configured on the uplink facing the corporate DHCP server?',
    options: [
      'ip dhcp snooping limit rate 100',
      'ip dhcp snooping trust',
      'switchport port-security maximum 2',
      'spanning-tree bpduguard enable',
    ],
    correctIndex: 1,
    explanation:
      'All switch ports default to untrusted under DHCP Snooping. Only uplinks connected to legitimate DHCP servers or relays should be marked "ip dhcp snooping trust".',
  },
  {
    id: 'ccna-10',
    track: 'ccna',
    domain: 'IP Services & Security',
    difficulty: 'Applied',
    prompt:
      'Where should an Extended IPv4 ACL filtering a specific TCP application port (TCP 443) from a subnet be placed according to Cisco best practice?',
    options: [
      'As close to the destination host as possible',
      'As close to the source of the traffic as possible',
      'Only on loopback interfaces',
      'Outboud on the Core switch management SVI',
    ],
    correctIndex: 1,
    explanation:
      'Extended ACLs inspect source/destination IPs and L4 ports, so placing them close to the source drops unwanted traffic immediately without wasting WAN/core bandwidth.',
  },
  {
    id: 'ccna-11',
    track: 'ccna',
    domain: 'IP Services & Security',
    difficulty: 'Associate',
    prompt:
      'Which NAT mechanism translates multiple private internal hosts onto a single public outside interface IPv4 address using unique source port mappings?',
    options: [
      'Static 1:1 NAT',
      'Dynamic NAT Pool without overload',
      'PAT (NAT Overload)',
      'NAT64 Stateless',
    ],
    correctIndex: 2,
    explanation:
      'Port Address Translation (PAT / NAT overload) tracks source TCP/UDP port numbers so thousands of internal hosts can share one public IP.',
  },
  {
    id: 'ccna-12',
    track: 'ccna',
    domain: 'Automation & Programmability',
    difficulty: 'Core',
    prompt:
      'Which architectural characteristic distinguishes an intent-based SDN controller (such as Cisco Catalyst Center) from traditional CLI-managed switches?',
    options: [
      'Elimination of MAC address tables in hardware',
      'Decoupling the control plane / centralized policy orchestration from distributed forwarding hardware via southbound APIs',
      'Replacing Ethernet frames with Token Ring',
      'Disabling SNMP and Syslog monitoring',
    ],
    correctIndex: 1,
    explanation:
      'SDN separates centralized control/orchestration (using REST northbound APIs and NETCONF/RESTCONF/OpenFlow southbound APIs) from the data plane.',
  },
];

export const COMPTIA_A_PLUS_EXAM_BANK: ServerExamQuestion[] = [
  {
    id: 'aplus-01',
    track: 'aplus',
    domain: 'ESD & Physical Safety',
    difficulty: 'Associate',
    prompt:
      'Before removing a DDR5 DIMM or PCIe GPU from an ATX workstation bench, what is the correct safety sequence?',
    options: [
      'Disconnect AC power, hold the power button 5s to discharge capacitors, and attach an ESD wrist strap to bare chassis ground',
      'Leave the PSU plugged in with the switch ON so the ground pin stays active while removing RAM',
      'Use a magnetized screwdriver to pry the retention clips loose',
      'Work on a wool mat to prevent static sparks',
    ],
    correctIndex: 0,
    explanation:
      'Unplugging AC, draining residual standby capacitor charge, and equalizing potential with an ESD wrist strap protects technicians and sensitive CMOS components.',
  },
  {
    id: 'aplus-02',
    track: 'aplus',
    domain: 'ESD & Physical Safety',
    difficulty: 'Core',
    prompt:
      'Why should a technician NEVER wear an ESD wrist strap while servicing the high-voltage primary capacitors inside a CRT monitor or open power supply unit?',
    options: [
      'It causes BIOS CMOS corruption',
      'Grounding the wrist provides a direct low-resistance path through the body to earth in the event of high-voltage contact',
      'The strap melts near copper coils',
      'High-voltage components do not hold electrical charge',
    ],
    correctIndex: 1,
    explanation:
      'ESD straps intentionally tie your skin to ground via a 1-megaohm resistor; around exposed high-voltage AC/DC rails, grounding increases electrocution risk.',
  },
  {
    id: 'aplus-03',
    track: 'aplus',
    domain: 'Hardware & Power Systems',
    difficulty: 'Applied',
    prompt:
      'A workstation powers on for 1 second, fans spin briefly, and the system immediately shuts down whenever a discrete 250W GPU is installed. Measuring the PSU +12V rail under load reads 10.6V. What is the diagnosis?',
    options: [
      'NVMe boot partition is formatted as MBR',
      'PSU +12V rail droop / insufficient wattage triggering over-current or under-voltage protection',
      'Monitor DisplayPort cable is unplugged',
      'CMOS battery voltage dropped below 3.0V',
    ],
    correctIndex: 1,
    explanation:
      'ATX tolerances require +12V within +/-5% (11.4V to 12.6V). Reading 10.6V indicates a failing or under-rated PSU unable to sustain GPU +12V current draw.',
  },
  {
    id: 'aplus-04',
    track: 'aplus',
    domain: 'Hardware & Power Systems',
    difficulty: 'Core',
    prompt:
      'Which motherboard power connector supplies dedicated +12V power specifically to the CPU voltage regulator module (VRM)?',
    options: [
      '24-pin ATX main connector',
      '4+4 pin (8-pin) EPS12V connector near the processor socket',
      '15-pin SATA power connector',
      '4-pin Molex peripheral connector',
    ],
    correctIndex: 1,
    explanation:
      'The 4+4 pin EPS12V connector near the top-left of the CPU socket delivers dedicated high-current +12V power to the CPU VRMs.',
  },
  {
    id: 'aplus-05',
    track: 'aplus',
    domain: 'Storage & Memory Diagnostics',
    difficulty: 'Core',
    prompt:
      'A technician installs two matching DDR4 RAM sticks in slots A1 and A2 on a 4-slot dual-channel motherboard. What happens?',
    options: [
      'The system operates in single-channel mode instead of optimal dual-channel mode',
      'The CPU socket pins bend immediately',
      'The NVMe M.2 slot drops to SATA speeds',
      'POST reports a GPU VRAM mismatch',
    ],
    correctIndex: 0,
    explanation:
      'Channel A occupies A1/A2 and Channel B occupies B1/B2. Populating A2 and B2 enables dual-channel interleaving; populating A1+A2 keeps both DIMMs on Channel A.',
  },
  {
    id: 'aplus-06',
    track: 'aplus',
    domain: 'Storage & Memory Diagnostics',
    difficulty: 'Applied',
    prompt:
      'Which RAID level requires a minimum of 3 drives, uses distributed parity, and survives a single-drive failure without data loss?',
    options: ['RAID 0', 'RAID 1', 'RAID 5', 'RAID 10'],
    correctIndex: 2,
    explanation:
      'RAID 5 stripes data and parity across at least 3 disks, tolerating 1 drive failure while preserving usable capacity of (N - 1) disks.',
  },
  {
    id: 'aplus-07',
    track: 'aplus',
    domain: 'Storage & Memory Diagnostics',
    difficulty: 'Associate',
    prompt:
      'An M.2 NVMe SSD installed in a motherboard slot is not detected in UEFI, even though the drive works in another PC. Checking the manual shows the slot shares PCIe lanes with SATA_5/6. What else should be verified?',
    options: [
      'That the M.2 slot supports PCIe NVMe (M-key) rather than SATA-only M.2 signaling',
      'That the motherboard audio header is plugged in',
      'That ECC unbuffered parity is turned on',
      'That Secure Boot is set to Legacy BIOS',
    ],
    correctIndex: 0,
    explanation:
      'M.2 slots can be wired for SATA-only, PCIe NVMe-only, or both. Installing an NVMe drive into a SATA-only M.2 socket results in zero detection.',
  },
  {
    id: 'aplus-08',
    track: 'aplus',
    domain: 'OS & Boot Troubleshooting',
    difficulty: 'Core',
    prompt:
      'After replacing a failed motherboard, a Windows 11 workstation displays "Inaccessible Boot Device" / BitLocker recovery prompt at startup. Which UEFI setting most often resolves a clean boot when the drive is healthy?',
    options: [
      'Switching SATA/NVMe controller mode between RAID/RST and AHCI to match the original OS installation',
      'Disabling CPU fan PWM monitoring',
      'Setting system clock to 1970',
      'Lowering monitor refresh rate to 60Hz',
    ],
    correctIndex: 0,
    explanation:
      'Windows fails to mount the system volume if the storage controller mode (AHCI vs RAID/VMD) changes after a motherboard replacement or CMOS clear.',
  },
  {
    id: 'aplus-09',
    track: 'aplus',
    domain: 'OS & Boot Troubleshooting',
    difficulty: 'Applied',
    prompt:
      'A Linux workstation boots to emergency shell after an operator added a second disk to /etc/fstab with an incorrect UUID. Which command confirms the true filesystem UUIDs before editing fstab?',
    options: ['blkid', 'ip route show', 'ethtool eth0', 'dmesg --clear'],
    correctIndex: 0,
    explanation:
      '"blkid" prints block device attributes including exact UUID and PARTUUID values so /etc/fstab mounts cleanly.',
  },
  {
    id: 'aplus-10',
    track: 'aplus',
    domain: 'OS & Boot Troubleshooting',
    difficulty: 'Associate',
    prompt:
      'Which CompTIA troubleshooting step immediately follows "Establish a theory of probable cause"?',
    options: [
      'Document findings, actions, and outcomes',
      'Test the theory to determine the cause',
      'Implement the solution or escalate',
      'Verify full system functionality',
    ],
    correctIndex: 1,
    explanation:
      'CompTIA 6-step methodology: 1) Identify problem, 2) Establish theory, 3) Test theory, 4) Establish plan & implement, 5) Verify functionality, 6) Document.',
  },
  {
    id: 'aplus-11',
    track: 'aplus',
    domain: 'Operational Security',
    difficulty: 'Core',
    prompt:
      'Before decommissioning a corporate laptop SSD slated for external recycling, which sanitization method ensures unrecoverable erasure when the drive will be reused?',
    options: [
      'Quick Format in Disk Management',
      'Deleting user folders and emptying the Recycle Bin',
      'Cryptographic erasure / NIST SP 800-88 Purge (Secure Erase) followed by verification',
      'Renaming the drive volume label',
    ],
    correctIndex: 2,
    explanation:
      'Quick formats only clear file allocation tables; NIST-compliant Purge / ATA Secure Erase / cryptographic wipe clears flash blocks reliably without destroying reusable media.',
  },
  {
    id: 'aplus-12',
    track: 'aplus',
    domain: 'Operational Security',
    difficulty: 'Applied',
    prompt:
      'A technician finds a workstation infected with persistent ransomware attempting SMB lateral movement across the lab subnet. What is the FIRST containment action?',
    options: [
      'Run disk defragmentation immediately',
      'Disconnect the host from the network (unplug Ethernet / disable Wi-Fi) while preserving volatile evidence',
      'Format the C: drive before alerting security',
      'Reboot into Safe Mode with Networking enabled',
    ],
    correctIndex: 1,
    explanation:
      'Network isolation immediately halts worm/SMB lateral propagation while avoiding destruction of forensic memory state.',
  },
];

export function selectExamQuestionsForTrack(track: CertExamTrack): ServerExamQuestion[] {
  if (track === 'ccna_200_301') {
    return [...CCNA_EXAM_BANK];
  }
  if (track === 'comptia_a_plus') {
    return [...COMPTIA_A_PLUS_EXAM_BANK];
  }
  // Dual Infrastructure: 7 CCNA + 7 CompTIA A+ carefully balanced
  return [
    COMPTIA_A_PLUS_EXAM_BANK[0],
    COMPTIA_A_PLUS_EXAM_BANK[1],
    COMPTIA_A_PLUS_EXAM_BANK[2],
    COMPTIA_A_PLUS_EXAM_BANK[4],
    COMPTIA_A_PLUS_EXAM_BANK[5],
    COMPTIA_A_PLUS_EXAM_BANK[7],
    COMPTIA_A_PLUS_EXAM_BANK[11],
    CCNA_EXAM_BANK[0],
    CCNA_EXAM_BANK[2],
    CCNA_EXAM_BANK[3],
    CCNA_EXAM_BANK[5],
    CCNA_EXAM_BANK[6],
    CCNA_EXAM_BANK[8],
    CCNA_EXAM_BANK[9],
  ];
}

export function findServerExamQuestion(questionId: string): ServerExamQuestion | undefined {
  return [...CCNA_EXAM_BANK, ...COMPTIA_A_PLUS_EXAM_BANK].find((q) => q.id === questionId);
}
