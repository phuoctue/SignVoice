"""Run in a disposable Linux container as root; every system command is a shim."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

KIT=Path(__file__).parent


@unittest.skipUnless(os.name=='posix' and os.geteuid()==0,'Use disposable Linux container as root')
class ScriptTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.bin=self.root/'bin'
        self.bin.mkdir()
        self.calls=self.root/'calls'
        self.environment={**os.environ,'PATH':str(self.bin)+os.pathsep+os.environ['PATH'],
                          'CALLS':str(self.calls),'STATE':str(self.root/'state')}

    def shim(self,name,body):
        path=self.bin/name
        path.write_text('#!/usr/local/bin/python\nimport os,sys,json\nfrom pathlib import Path\n'+body)
        path.chmod(0o755)

    def run_script(self,name,*args,**env):
        source=(KIT/name).read_text()
        source=source.replace('/opt/signvoice-ai/source',str(self.root/'source'))
        source=source.replace('/etc/signvoice-ai/host.env',str(self.root/'host.env'))
        source=source.replace('/etc/',str(self.root/'etc')+'/')
        source=source.replace('/opt/signvoice-ai',str(self.root/'opt'))
        path=self.root/name
        path.write_text(source)
        return subprocess.run(['bash',str(path),*args],capture_output=True,text=True,
                              env={**self.environment,**env})

    def test_update_keeps_old_revision_on_build_failure_and_never_prints_secret(self):
        (self.root/'source').mkdir()
        config=self.root/'host.env'
        config.write_text('AI_UPSTREAM_TOKEN=fixture-private\nAI_IMAGE_TAG=old\n')
        self.shim('git',"if sys.argv[1]=='rev-parse': print('a'*40)\n")
        self.shim('docker',"with Path(os.environ['CALLS']).open('a') as f: f.write(json.dumps(sys.argv[1:])+'\\n')\nif 'build' in sys.argv and os.getenv('FAIL_BUILD'): sys.exit(17)\n")
        failed=self.run_script('update.sh','abc123',FAIL_BUILD='1')
        self.assertEqual(failed.returncode,17)
        self.assertIn('AI_IMAGE_TAG=old',config.read_text())
        self.assertFalse(any('up' in json.loads(row) for row in self.calls.read_text().splitlines()))
        passed=self.run_script('update.sh','abc123')
        self.assertEqual(passed.returncode,0,passed.stderr)
        self.assertIn('AI_IMAGE_TAG='+'a'*40,config.read_text())
        self.assertNotIn('fixture-private',passed.stdout+passed.stderr+failed.stdout+failed.stderr)
        self.assertNotEqual(self.run_script('update.sh','-bad').returncode,0)

    def test_firewall_is_idempotent_and_preserves_existing_ssh_rule(self):
        state=self.root/'state'
        state.write_text(json.dumps({'chains':['INPUT','DOCKER-USER'],
            'rules':[['INPUT','-p','tcp','--dport','22','-j','ACCEPT']]}))
        self.shim('ip',"print('default via 10.0.0.1 dev eth0')\n")
        self.shim('netfilter-persistent','sys.exit(0)\n')
        self.shim('iptables', '''
p=Path(os.environ['STATE']); s=json.loads(p.read_text()); a=sys.argv[1:]
if a[0]=='-S': sys.exit(0 if a[1] in s['chains'] else 1)
if a[0]=='-N': s['chains'].append(a[1])
else:
    rule=a[1:]
    if a[0]=='-I': rule=rule[:1]+rule[2:]
    if a[0]=='-C': sys.exit(0 if rule in s['rules'] else 1)
    assert a[0] in ('-A','-I'),a
    s['rules'].append(rule)
p.write_text(json.dumps(s))
''')
        first=self.run_script('firewall.sh')
        self.assertEqual(first.returncode,0,first.stderr)
        expected=state.read_text()
        second=self.run_script('firewall.sh')
        self.assertEqual(second.returncode,0,second.stderr)
        self.assertEqual(state.read_text(),expected)
        rules=json.loads(expected)['rules']
        self.assertIn(['INPUT','-p','tcp','--dport','22','-j','ACCEPT'],rules)
        self.assertEqual([r for r in rules if r[0]=='INPUT' and '22' not in r],
            [['INPUT','-p','tcp','-m','multiport','--dports','80,443','-j','ACCEPT']])
        self.assertIn(['SIGNVOICE_AI','-j','DROP'],rules)

    def test_bootstrap_new_no_checkout_clone_and_existing_dirty_checkout(self):
        etc=self.root/'etc'
        (etc/'apt/sources.list.d').mkdir(parents=True)
        (etc/'os-release').write_text('ID=ubuntu\nVERSION_ID=24.04\nVERSION_CODENAME=noble\n')
        self.shim('uname',"print('aarch64')\n")
        for command in ['apt-get','systemctl']:
            self.shim(command,'sys.exit(0)\n')
        self.shim('curl',"Path(sys.argv[sys.argv.index('-o')+1]).write_text('fixture')\n")
        self.shim('openssl',"print('a'*64)\n")
        self.shim('git','''
a=sys.argv[1:]
if a[0]=='clone':
    root=Path(a[-1]); (root/'.git').mkdir(parents=True)
    kit=root/'deploy/ai-host'; kit.mkdir(parents=True)
    for name in ['firewall.sh','update.sh']:
        (kit/name).write_text('#!/bin/bash\\nexit 0\\n')
    sys.exit(0)
assert a[0]=='-C',a
root=Path(a[1]); a=a[2:]
if a[0]=='remote': print('https://github.com/example/SignVoice.git')
elif a[0]=='diff':
    # A fresh --no-checkout clone has no initialized index; cached diff is dirty.
    sys.exit(1 if (root/'dirty').exists() or ('--cached' in a and not (root/'checked-out').exists()) else 0)
elif a[0]=='checkout': (root/'checked-out').touch()
elif a[0]!='fetch': raise AssertionError(a)
''')
        result=self.run_script('bootstrap.sh','https://github.com/example/SignVoice.git','a'*40,'host.example')
        self.assertEqual(result.returncode,0,result.stderr)
        checkout=self.root/'source'
        self.assertTrue((checkout/'checked-out').exists())
        (checkout/'dirty').touch()
        self.assertNotEqual(self.run_script('bootstrap.sh','https://github.com/example/SignVoice.git','a'*40,'host.example').returncode,0)


if __name__=='__main__':unittest.main()
